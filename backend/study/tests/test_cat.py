from datetime import datetime, timedelta, timezone

from study import cat


def test_correct_answer_earns_one_kibble():
    result = cat.answer(streak=0, best_streak=0, correct=True)
    assert (result.kibble, result.streak, result.mood) == (1, 1, "happy")


def test_every_fifth_in_a_row_earns_a_bonus_kibble():
    result = cat.answer(streak=4, best_streak=4, correct=True)
    assert result.kibble == 2
    assert result.best_streak == 5


def test_wrong_answer_makes_her_sad_but_costs_nothing():
    result = cat.answer(streak=7, best_streak=9, correct=False)
    assert (result.kibble, result.streak, result.best_streak, result.mood) == (0, 0, 9, "sad")


def test_feeding_fills_up_to_the_max():
    assert cat.feed(40, 1) == 40 + cat.FULLNESS_PER_KIBBLE
    assert cat.feed(99, 2) == cat.MAX_FULLNESS


def test_each_breed_gets_hungry_at_its_own_rate():
    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    later = start + timedelta(hours=4)
    biscuit, yuzu = cat.BY_KEY["biscuit"], cat.BY_KEY["yuzu"]
    assert cat.decayed(80, start, later, biscuit.hunger_per_hour) < cat.decayed(80, start, later, yuzu.hunger_per_hour)
    assert cat.decayed(10, start, start + timedelta(days=10), 2) == 0


def test_resting_mood():
    assert cat.resting_mood(5) == "hungry"
    assert cat.resting_mood(50) == "content"
    assert cat.resting_mood(95) == "full"


def test_five_cats_to_start_and_fancy_ones_last():
    starters = [b.key for b in cat.BREEDS if b.unlock_at == 0]
    assert starters == ["nimbus", "mochi", "biscuit", "pebble", "toast"]
    fancy = [b for b in cat.BREEDS if b.fancy]
    assert min(b.unlock_at for b in fancy) > max(b.unlock_at for b in cat.BREEDS if not b.fancy)
    assert [b.unlock_at for b in cat.BREEDS] == sorted(b.unlock_at for b in cat.BREEDS)


def test_newly_unlocked_reports_crossed_thresholds_once():
    assert [b.key for b in cat.newly_unlocked(9, 10)] == ["pepper"]
    assert cat.newly_unlocked(10, 11) == []
    assert [b.key for b in cat.newly_unlocked(0, 20)] == ["pepper", "nori"]
