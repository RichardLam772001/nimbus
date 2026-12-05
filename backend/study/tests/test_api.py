import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from study import llm
from study import cat as cat_rules
from study.models import Deck, Progress

EXTRACTION = {
    "kept": [
        {"point": "Osmosis moves water toward higher solute concentration.", "excerpt": "water moves", "source": "lecture.vtt", "topic": "Osmosis"},
        {"point": "ATP is produced in mitochondria.", "excerpt": "ATP", "source": "Pasted text", "topic": "Cells"},
    ],
    "left_out": [
        {"excerpt": "Fun fact, my cat hates water", "source": "lecture.vtt", "category": "not_on_exam", "reason": "The professor said it won't be tested."},
        {"excerpt": "Office hours moved to Friday", "source": "lecture.vtt", "category": "logistics", "reason": "Course logistics."},
    ],
}
QUESTIONS = {
    "questions": [
        {"type": "mc", "prompt": "Where is ATP produced?", "choices": ["Mitochondria", "Nucleus", "Ribosome", "Vacuole"], "answer": "Mitochondria", "explanation": "Respiration.", "point_ids": [2]},
        {"type": "fill", "prompt": "Water moves toward higher ____ concentration.", "answer": "solute", "accepted": ["solutes"], "explanation": "Osmosis.", "point_ids": [1]},
    ]
}


@pytest.fixture
def fake_llm(monkeypatch):
    calls = []

    def complete_json(system, user, max_tokens=16000):
        calls.append(user)
        return EXTRACTION if "Sort this material" in user else QUESTIONS

    monkeypatch.setattr(llm, "complete_json", complete_json)
    return calls


@pytest.fixture
def client():
    return APIClient()


def create_deck(client, **extra):
    data = {
        "title": "Bio midterm",
        "pasted_text": "ATP is produced in mitochondria.",
        "include_mc": "true",
        "include_fill": "true",
        "count": "10",
        "files": [SimpleUploadedFile("lecture.vtt", b"WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nwater moves\n")],
        **extra,
    }
    return client.post("/api/decks", data, format="multipart")


@pytest.mark.django_db
def test_health_is_open(client):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["ok"] is True


@pytest.mark.django_db
def test_create_deck_stores_kept_left_out_and_questions(client, fake_llm):
    res = create_deck(client)
    assert res.status_code == 201, res.content
    body = res.json()
    assert body["kept_count"] == 2
    assert body["left_out_count"] == 2
    assert body["question_count"] == 2
    assert {s["kind"] for s in body["sources"]} == {"transcript", "notes"}
    left = [p for p in body["points"] if not p["kept"]]
    assert left[0]["category"] == "not_on_exam"
    fill = next(q for q in body["questions"] if q["kind"] == "fill")
    assert fill["topic"] == "Osmosis"
    # The transcript reached the model with its timestamps removed.
    assert "water moves" in fake_llm[0] and "-->" not in fake_llm[0]


@pytest.mark.django_db
def test_create_deck_requires_material_and_a_question_type(client, fake_llm):
    assert client.post("/api/decks", {"title": "x"}, format="multipart").status_code == 400
    res = create_deck(client, include_mc="false", include_fill="false")
    assert res.status_code == 400
    assert Deck.objects.count() == 0


@pytest.mark.django_db
def test_unsupported_file_is_a_clear_400(client, fake_llm):
    res = create_deck(client, files=[SimpleUploadedFile("pic.heic", b"...")])
    assert res.status_code == 400
    assert "isn't supported" in res.json()["detail"]


@pytest.mark.django_db
def test_model_failure_returns_502_and_saves_nothing(client, monkeypatch):
    def boom(*args, **kwargs):
        raise llm.LLMError("AuthenticationError: bad key")

    monkeypatch.setattr(llm, "complete_json", boom)
    res = create_deck(client)
    assert res.status_code == 502
    assert "bad key" in res.json()["detail"]
    assert Deck.objects.count() == 0


@pytest.mark.django_db
def test_list_and_delete(client, fake_llm):
    deck_id = create_deck(client).json()["id"]
    listed = client.get("/api/decks").json()
    assert listed[0]["question_count"] == 2 and listed[0]["left_out_count"] == 2
    assert client.delete(f"/api/decks/{deck_id}").status_code == 204
    assert client.get(f"/api/decks/{deck_id}").status_code == 404


def answer(client, qid, text):
    return client.post(f"/api/questions/{qid}/answer", {"answer": text}, format="json").json()


@pytest.mark.django_db
def test_five_cats_start_unlocked(client):
    body = client.get("/api/cats").json()
    unlocked = [c["key"] for c in body["cats"] if c["unlocked"]]
    assert unlocked == ["nimbus", "mochi", "biscuit", "pebble", "toast"]
    assert body["progress"]["active_cat"] == "nimbus"
    locked = next(c for c in body["cats"] if c["key"] == "chomp")
    assert locked["mood"] == "locked" and locked["fullness"] is None and locked["fancy"] is True


@pytest.mark.django_db
def test_answering_feeds_the_chosen_cat(client, fake_llm):
    deck = create_deck(client).json()
    mc = next(q for q in deck["questions"] if q["kind"] == "mc")
    fill = next(q for q in deck["questions"] if q["kind"] == "fill")

    client.post("/api/cats/mochi/feed-next")
    right = answer(client, mc["id"], "Mitochondria")
    assert right["correct"] is True
    assert right["kibble_earned"] == 1
    assert right["cat"]["key"] == "mochi"
    assert right["cat"]["mood"] == "happy"
    assert right["cat"]["fullness"] == pytest.approx(cat_rules.STARTING_FULLNESS + cat_rules.FULLNESS_PER_KIBBLE, abs=0.1)

    wrong = answer(client, fill["id"], "sugar")
    assert wrong["correct"] is False
    assert wrong["answer"] == "solute"
    assert wrong["cat"]["mood"] == "sad"
    assert wrong["progress"]["streak"] == 0

    assert answer(client, fill["id"], "Solutes")["correct"] is True

    cats = {c["key"]: c for c in client.get("/api/cats").json()["cats"]}
    assert cats["mochi"]["kibble_eaten"] == 2
    assert cats["nimbus"]["kibble_eaten"] == 0
    assert Progress.load().total_wrong == 1


@pytest.mark.django_db
def test_reaching_a_threshold_unlocks_a_cat(client, fake_llm):
    deck = create_deck(client).json()
    mc = next(q for q in deck["questions"] if q["kind"] == "mc")
    progress = Progress.load()
    progress.total_correct = 9
    progress.save()

    result = answer(client, mc["id"], "Mitochondria")
    assert [c["key"] for c in result["unlocked"]] == ["pepper"]
    assert result["unlocked"][0]["unlocked"] is True
    assert answer(client, mc["id"], "Mitochondria")["unlocked"] == []
    assert client.post("/api/cats/pepper/feed-next").json()["progress"]["active_cat"] == "pepper"


@pytest.mark.django_db
def test_cannot_feed_or_rename_a_locked_cat(client):
    assert client.post("/api/cats/chomp/feed-next").status_code == 400
    assert client.patch("/api/cats/chomp", {"name": "Fin"}, format="json").status_code == 404


@pytest.mark.django_db
def test_rename_cat(client):
    cats = client.patch("/api/cats/nimbus", {"name": "Pip"}, format="json").json()["cats"]
    assert cats[0]["name"] == "Pip"
    assert client.patch("/api/cats/nimbus", {"name": " "}, format="json").status_code == 400


@pytest.mark.django_db
def test_access_code_gate(client, settings):
    settings.ACCESS_CODE = "owl"
    assert client.get("/api/health").status_code == 200
    assert client.get("/api/decks").status_code == 401
    assert client.get("/api/decks", HTTP_X_ACCESS_CODE="nope").status_code == 401
    assert client.get("/api/decks", HTTP_X_ACCESS_CODE="owl").status_code == 200
