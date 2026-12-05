import json

import pytest
from rest_framework.test import APIClient

from study import generation, llm, prompts
from study.models import Question

from .test_api import create_deck, fake_llm  # noqa: F401  (fixture)


@pytest.fixture
def client():
    return APIClient()


def reply(questions):
    return "Here you go:\n```json\n" + json.dumps({"questions": questions}) + "\n```"


NEW_MC = {
    "type": "mc", "prompt": "Which organelle makes most of a cell's ATP?",
    "choices": ["Golgi body", "Mitochondrion", "Lysosome", "Nucleus"], "answer": "Mitochondrion",
    "explanation": "Respiration happens there.", "point_ids": [2],
}
NEW_FILL = {
    "type": "fill", "prompt": "Osmosis moves ____ across a membrane.", "answer": "water",
    "accepted": [], "explanation": "It's about water.", "point_ids": [1],
}


@pytest.mark.django_db
def test_prompt_lists_the_points_and_the_questions_to_avoid(client, fake_llm):
    deck = create_deck(client).json()
    res = client.get(f"/api/decks/{deck['id']}/questions/prompt?count=7")
    assert res.status_code == 200
    prompt = res.json()["prompt"]
    assert "Write 7 questions" in prompt
    assert "1. [Osmosis] Osmosis moves water toward higher solute concentration." in prompt
    assert "2. [Cells] ATP is produced in mitochondria." in prompt
    assert "- Where is ATP produced?" in prompt
    assert "don't repeat or reword" in prompt
    assert '"questions"' in prompt and "```json" in prompt


@pytest.mark.django_db
def test_pasted_questions_are_added_and_repeats_skipped(client, fake_llm):
    deck = create_deck(client).json()
    repeat = {**NEW_MC, "prompt": "Where is ATP produced?"}
    res = client.put(
        f"/api/decks/{deck['id']}/questions", {"reply": reply([NEW_MC, NEW_FILL, repeat, NEW_MC])}, format="json"
    )
    assert res.status_code == 200
    body = res.json()
    assert body["added"] == 2
    prompts_now = [q["prompt"] for q in body["deck"]["questions"]]
    assert prompts_now[-2:] == [NEW_MC["prompt"], NEW_FILL["prompt"]]
    assert body["deck"]["question_count"] == 4
    added = Question.objects.get(prompt=NEW_MC["prompt"])
    assert added.topic == "Cells"
    assert [p.point for p in added.points.all()] == ["ATP is produced in mitochondria."]


@pytest.mark.django_db
def test_question_types_the_set_leaves_out_are_skipped(client, fake_llm):
    deck = create_deck(client, include_fill="false").json()
    res = client.put(f"/api/decks/{deck['id']}/questions", {"reply": reply([NEW_FILL])}, format="json")
    assert res.status_code == 400
    assert "no usable questions" in res.json()["detail"]


@pytest.mark.django_db
@pytest.mark.parametrize("text, message", [("", "Paste ChatGPT's reply first"), ("Sorry, I can't.", "Couldn't find the questions")])
def test_bad_replies_explain_what_to_do(client, fake_llm, text, message):
    deck = create_deck(client).json()
    res = client.put(f"/api/decks/{deck['id']}/questions", {"reply": text}, format="json")
    assert res.status_code == 400
    assert message in res.json()["detail"]


@pytest.mark.django_db
def test_in_app_model_writes_more(client, fake_llm, monkeypatch):
    deck = create_deck(client).json()
    seen = []
    monkeypatch.setattr(llm, "complete_json", lambda system, user, max_tokens=16000: seen.append(user) or {"questions": [NEW_MC]})
    res = client.post(f"/api/decks/{deck['id']}/questions", {"count": 5}, format="json")
    assert res.status_code == 200
    assert res.json()["added"] == 1
    assert "Write 5 questions" in seen[0] and "- Where is ATP produced?" in seen[0]


def test_prompt_with_no_questions_yet():
    text = prompts.chatgpt_more_prompt([(1, "", "A point")], [], 5, ["mc"])
    assert "1. [General] A point" in text
    assert prompts.NO_QUESTIONS_YET in text
    assert generation.MAX_MORE >= 10
