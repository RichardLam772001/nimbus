"""Making a study set by copying a prompt into ChatGPT and pasting its reply back."""

import json

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from study import generation, llm
from study.models import Deck

REPLY = {
    "kept": [
        {"id": 1, "point": "Osmosis moves water toward higher solute concentration.", "excerpt": "water moves", "source": "lecture.vtt", "topic": "Osmosis"},
        {"id": 2, "point": "ATP is made in mitochondria.", "excerpt": "ATP", "source": "Pasted text", "topic": "Cells"},
    ],
    "left_out": [
        {"excerpt": "Fun fact, my cat hates water", "source": "lecture.vtt", "category": "not_on_exam", "reason": "Not on the exam."},
    ],
    "questions": [
        {"type": "mc", "prompt": "Where is ATP made?", "choices": ["Mitochondria", "Nucleus", "Ribosome", "Vacuole"], "answer": "Mitochondria", "explanation": "Respiration.", "point_ids": [2]},
        {"type": "fill", "prompt": "Water moves toward higher ____ concentration.", "answer": "solute", "accepted": ["solutes"], "explanation": "Osmosis.", "point_ids": [1]},
        {"type": "mc", "prompt": "Broken", "choices": ["A", "B"], "answer": "A", "point_ids": [1]},
    ],
}


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def no_model(monkeypatch):
    """Fail loudly if anything tries to call a model: this flow must not need a key."""

    def boom(*args, **kwargs):
        raise AssertionError("the ChatGPT flow must not call the model")

    monkeypatch.setattr(llm, "complete_json", boom)


SOURCES = [
    {"name": "lecture.vtt", "kind": "transcript", "text": "water moves. Fun fact, my cat hates water."},
    {"name": "Pasted text", "kind": "notes", "text": "ATP is made in mitochondria."},
]


def import_reply(client, reply, **extra):
    body = {"title": "Bio", "include_mc": True, "include_fill": True, "sources": SOURCES, "reply": reply, **extra}
    return client.post("/api/decks/import", body, format="json")


@pytest.mark.django_db
def test_prompt_contains_the_rules_the_format_and_the_material(client, no_model):
    res = client.post(
        "/api/decks/prompt",
        {
            "pasted_text": "ATP is made in mitochondria.",
            "files": [SimpleUploadedFile("lecture.vtt", b"WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nwater moves\n")],
            "include_fill": "false",
            "count": "12",
        },
        format="multipart",
    )
    assert res.status_code == 200
    body = res.json()
    prompt = body["prompt"]
    assert "won't be on the" in prompt and "logistics" in prompt  # what to leave out
    assert "Write 12 questions" in prompt and "Use only multiple choice" in prompt
    assert '"point_ids"' in prompt and "```json" in prompt  # how to reply
    assert '=== SOURCE: "lecture.vtt" (type: transcript) ===\nwater moves' in prompt
    assert "-->" not in prompt
    assert body["chars"] == len(prompt)
    assert [s["name"] for s in body["sources"]] == ["lecture.vtt", "Pasted text"]
    assert Deck.objects.count() == 0


@pytest.mark.django_db
def test_prompt_needs_material(client):
    assert client.post("/api/decks/prompt", {}, format="multipart").status_code == 400


@pytest.mark.django_db
def test_pasted_reply_becomes_a_study_set(client, no_model):
    pasted = "Sure! Here's your study set:\n\n```json\n" + json.dumps(REPLY, indent=2) + "\n```\nGood luck!"
    res = import_reply(client, pasted)
    assert res.status_code == 201, res.content
    deck = res.json()
    assert deck["kept_count"] == 2 and deck["left_out_count"] == 1
    assert deck["question_count"] == 2  # the broken question was dropped
    fill = next(q for q in deck["questions"] if q["kind"] == "fill")
    assert fill["topic"] == "Osmosis"  # linked through point id 1
    assert {s["name"] for s in deck["sources"]} == {"lecture.vtt", "Pasted text"}


@pytest.mark.django_db
def test_disabled_question_types_are_skipped(client, no_model):
    deck = import_reply(client, json.dumps(REPLY), include_mc=False).json()
    assert [q["kind"] for q in deck["questions"]] == ["fill"]


@pytest.mark.django_db
@pytest.mark.parametrize(
    "reply,message",
    [
        ("", "Paste ChatGPT's reply"),
        ("I can't help with that.", "Couldn't find the study set"),
        ('```json\n{"kept": [], "questions": []}\n```', "no kept points"),
        (json.dumps({**REPLY, "questions": [REPLY["questions"][2]]}), "no usable questions"),
    ],
)
def test_bad_replies_explain_what_to_do(client, no_model, reply, message):
    res = import_reply(client, reply)
    assert res.status_code == 400
    assert message in res.json()["detail"]
    assert Deck.objects.count() == 0


@pytest.mark.django_db
def test_import_needs_a_title_and_material(client, no_model):
    assert import_reply(client, json.dumps(REPLY), title="").status_code == 400
    assert import_reply(client, json.dumps(REPLY), sources=[]).status_code == 400


def test_questions_without_ids_link_by_position():
    reply = {**REPLY, "kept": [{k: v for k, v in p.items() if k != "id"} for p in REPLY["kept"]]}
    plan, questions = generation.read_reply(json.dumps(reply), ["mc", "fill"])
    assert [q["point_ids"] for q in questions] == [[2], [1]]


@pytest.mark.django_db
def test_health_says_whether_a_key_is_set(client, settings, monkeypatch):
    for key in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "MISTRAL_API_KEY", "GROQ_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    settings.LLM_API_KEY = ""
    assert client.get("/api/health").json()["llm_configured"] is False
    settings.LLM_API_KEY = "sk-test"
    assert client.get("/api/health").json()["llm_configured"] is True
