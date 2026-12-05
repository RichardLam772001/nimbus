"""Study guides: the material with the filler cut out, written by ChatGPT or the app."""

import pytest
from rest_framework.test import APIClient

from study import generation, llm, prompts
from study.frontend_export import shared_data
from study.models import Deck, Source

GUIDE = "# Neurons\n\n## Signalling\n- **Neurons** carry electrical signals.\n\n## Quick review\n- Neurons signal."


@pytest.fixture
def client():
    return APIClient()


@pytest.fixture
def deck(db):
    d = Deck.objects.create(title="Neuro")
    Source.objects.create(deck=d, name="lecture.vtt", kind="transcript", text="Neurons carry signals. Fun fact: my cat is Axon.")
    return d


def test_prompt_has_the_cut_rules_the_format_and_the_material(client, deck, monkeypatch):
    monkeypatch.setattr(llm, "complete_text", lambda *a, **k: pytest.fail("the ChatGPT flow must not call the model"))
    body = client.get(f"/api/decks/{deck.id}/guide/prompt").json()
    prompt = body["prompt"]
    assert "won't be on the" in prompt and "fun fact" in prompt.lower()  # the same rules as questions
    assert "## Quick review" in prompt and "```markdown" in prompt
    assert '=== SOURCE: "lecture.vtt" (type: transcript) ===\nNeurons carry signals.' in prompt
    assert body["chars"] == len(prompt)


def test_pasted_guide_is_saved_without_chatgpt_chatter(client, deck):
    reply = "Sure! Here's your guide:\n\n```markdown\n" + GUIDE + "\n```\nLet me know if you want more."
    res = client.put(f"/api/decks/{deck.id}/guide", {"guide": reply}, format="json")
    assert res.status_code == 200
    assert res.json()["guide"] == GUIDE
    deck.refresh_from_db()
    assert deck.guide == GUIDE


def test_plain_markdown_is_saved_as_is(client, deck):
    assert client.put(f"/api/decks/{deck.id}/guide", {"guide": GUIDE}, format="json").json()["guide"] == GUIDE


def test_empty_guide_is_rejected(client, deck):
    res = client.put(f"/api/decks/{deck.id}/guide", {"guide": "  "}, format="json")
    assert res.status_code == 400
    assert "Paste the study guide" in res.json()["detail"]


def test_app_writes_the_guide_with_its_model(client, deck, monkeypatch):
    seen = {}

    def complete_text(system, user, max_tokens=16000):
        seen["system"], seen["user"] = system, user
        return "```md\n" + GUIDE + "\n```"

    monkeypatch.setattr(llm, "complete_text", complete_text)
    res = client.post(f"/api/decks/{deck.id}/guide")
    assert res.status_code == 200
    assert res.json()["guide"] == GUIDE
    assert "Quick review" in seen["system"] and "Neurons carry signals." in seen["user"]


def test_model_failure_is_a_502(client, deck, monkeypatch):
    def boom(*a, **k):
        raise llm.LLMError("AuthenticationError: no key")

    monkeypatch.setattr(llm, "complete_text", boom)
    assert client.post(f"/api/decks/{deck.id}/guide").status_code == 502


def test_new_study_sets_start_without_a_guide(client, deck):
    assert client.get(f"/api/decks/{deck.id}").json()["guide"] == ""


def test_browser_template_rebuilds_the_exact_guide_prompt():
    data = shared_data()
    sources = [("week1.vtt", "transcript", "Neurons fire."), ("Pasted text", "notes", "Glia support.")]
    p = data["prompt"]
    block = "\n\n".join(
        p["source_block"].replace(p["name_token"], n).replace(p["kind_token"], k).replace(p["text_token"], t)
        for n, k, t in sources
    )
    rebuilt = data["guide_prompt"]["template"].replace(data["guide_prompt"]["material_token"], block)
    assert rebuilt == prompts.chatgpt_guide_prompt(sources)


def test_clean_guide_limits():
    with pytest.raises(generation.ReplyError):
        generation.clean_guide("")
    with pytest.raises(generation.ReplyError):
        generation.clean_guide("x" * (generation.MAX_GUIDE_CHARS + 1))
