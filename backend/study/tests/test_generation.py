import random

import pytest

from study import generation, llm, prompts


def test_parse_json_reply_handles_fences_and_prose():
    assert llm.parse_json_reply('```json\n{"a": 1}\n```') == {"a": 1}
    assert llm.parse_json_reply('Here you go:\n{"a": [1, 2]}\nThanks') == {"a": [1, 2]}


def test_parse_json_reply_rejects_non_json():
    with pytest.raises(llm.LLMError):
        llm.parse_json_reply("I can't help with that.")


def test_chunk_sources_splits_long_text_and_batches_short_ones():
    sources = [
        generation.SourceInput("a", "notes", "x" * 30),
        generation.SourceInput("b", "notes", "y" * 30),
        generation.SourceInput("c", "transcript", "z" * 250),
    ]
    batches = generation.chunk_sources(sources, limit=100)
    names = [[name for name, _, _ in batch] for batch in batches]
    assert names[0] == ["a", "b"]
    assert "c (part 1 of 3)" in names[1]
    assert sum(len(batch) for batch in batches) == 5


MC = {
    "type": "mc",
    "prompt": "Which organelle makes ATP?",
    "choices": ["Mitochondria", "Ribosome", "Golgi body", "Nucleus"],
    "answer": "Mitochondria",
    "explanation": "Cellular respiration happens there.",
    "point_ids": [1, 99],
}


def test_clean_question_keeps_valid_mc_and_drops_unknown_point_ids():
    q = generation.clean_question(MC, ["mc", "fill"], {1, 2}, random.Random(0))
    assert q["point_ids"] == [1]
    assert sorted(q["choices"]) == sorted(MC["choices"])


@pytest.mark.parametrize(
    "change",
    [
        {"choices": ["A", "B", "C"]},  # three choices
        {"answer": "Chloroplast"},  # answer not among choices
        {"choices": ["Mitochondria", "Mitochondria", "B", "C"]},  # duplicates
        {"type": "essay"},
    ],
)
def test_clean_question_rejects_bad_mc(change):
    assert generation.clean_question({**MC, **change}, ["mc", "fill"], {1}, random.Random(0)) is None


def test_clean_question_respects_disabled_types():
    assert generation.clean_question(MC, ["fill"], {1}, random.Random(0)) is None


def test_fill_needs_exactly_one_blank():
    good = {"type": "fill", "prompt": "The powerhouse is the ____.", "answer": "mitochondria", "accepted": ["mitochondrion"]}
    assert generation.clean_question(good, ["fill"], set(), random.Random(0))["accepted"] == ["mitochondrion"]
    bad = {**good, "prompt": "The ____ is the ____."}
    assert generation.clean_question(bad, ["fill"], set(), random.Random(0)) is None


def test_question_prompt_lists_points_and_types():
    text = prompts.question_user([(1, "Cells", "ATP is made in mitochondria.")], 10, ["fill"])
    assert "Write 10 questions" in text
    assert "1. [Cells] ATP is made in mitochondria." in text
    assert "Use only fill in the blank" in text


def test_extract_prompt_covers_exclusion_rules():
    for phrase in ["won't be on the", "fun fact", "logistics", "overrides"]:
        assert phrase in prompts.EXTRACT_SYSTEM.lower()
