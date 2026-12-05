import pytest
from rest_framework.test import APIClient

from study import cat as cat_rules
from study.models import Cat, Progress

from .test_api import create_deck, fake_llm  # noqa: F401  (fixture)


@pytest.fixture
def client():
    return APIClient()


def answer(client, qid, text):
    return client.post(f"/api/questions/{qid}/answer", {"answer": text}, format="json").json()


def make_full(key="nimbus"):
    client = APIClient()
    client.get("/api/cats")  # creates the starter cats
    Cat.objects.filter(key=key).update(fullness=95.0, happiness=40.0)


@pytest.mark.django_db
def test_a_full_cat_earns_a_pet_instead_of_kibble(client, fake_llm):
    mc = next(q for q in create_deck(client).json()["questions"] if q["kind"] == "mc")
    make_full()
    res = answer(client, mc["id"], "Mitochondria")
    assert res["correct"] is True
    assert res["kibble_earned"] == 0
    assert res["pets_earned"] == 1
    assert res["progress"]["pets_banked"] == 1
    assert res["progress"]["kibble_total"] == 0
    assert res["cat"]["fullness"] == pytest.approx(95.0, abs=0.1)
    assert Cat.objects.get(key="nimbus").kibble_eaten == 0


@pytest.mark.django_db
def test_spending_a_pet_makes_her_happier(client, fake_llm):
    mc = next(q for q in create_deck(client).json()["questions"] if q["kind"] == "mc")
    make_full()
    answer(client, mc["id"], "Mitochondria")

    res = client.post("/api/cats/nimbus/pet", {"kind": "belly_rub"}, format="json")
    assert res.status_code == 200
    body = res.json()
    assert body["kind"] == "belly_rub"
    assert body["cat"]["happiness"] == pytest.approx(40.0 + cat_rules.HAPPINESS_PER_PET, abs=0.1)
    assert body["cat"]["pets"] == 1
    assert body["cat"]["mood"] == "happy"
    assert body["progress"]["pets_banked"] == 0

    # No pets left: the next one has to be earned.
    again = client.post("/api/cats/nimbus/pet", {"kind": "head_pat"}, format="json")
    assert again.status_code == 400
    assert "Answer a question right" in again.json()["detail"]


@pytest.mark.django_db
def test_pets_can_go_to_any_unlocked_cat_but_only_known_kinds(client):
    client.get("/api/cats")
    Progress.objects.filter(pk=1).update(pets_banked=2)
    assert client.post("/api/cats/mochi/pet", {"kind": "chin_scratch"}, format="json").status_code == 200
    assert client.post("/api/cats/mochi/pet", {"kind": "tail_pull"}, format="json").status_code == 400
    assert client.post("/api/cats/chomp/pet", {"kind": "head_pat"}, format="json").status_code == 400
    assert Progress.load().pets_banked == 1


@pytest.mark.django_db
def test_hungry_cats_still_eat_and_happiness_is_reported(client, fake_llm):
    mc = next(q for q in create_deck(client).json()["questions"] if q["kind"] == "mc")
    res = answer(client, mc["id"], "Mitochondria")
    assert res["kibble_earned"] == 1 and res["pets_earned"] == 0
    assert res["cat"]["happiness"] == pytest.approx(cat_rules.STARTING_HAPPINESS, abs=0.1)


def test_happiness_wears_off_slowly_and_caps():
    from datetime import datetime, timedelta

    start = datetime(2026, 1, 1)
    assert cat_rules.happiness_now(50, start, start + timedelta(hours=10)) == pytest.approx(40)
    assert cat_rules.pet(95) == cat_rules.MAX_HAPPINESS
