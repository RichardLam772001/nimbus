"""The pets: who exists, when each unlocks, how fast each gets hungry, and feeding rules.

Everything here is pure so it's easy to test. Sprites for each key live in
frontend/src/cats/sprites.ts.
"""

from dataclasses import dataclass
from datetime import datetime

MAX_FULLNESS = 100.0
FULLNESS_PER_KIBBLE = 6.0
STREAK_BONUS_EVERY = 5
STARTING_FULLNESS = 50.0
FULL_AT = 90.0

MAX_HAPPINESS = 100.0
STARTING_HAPPINESS = 50.0
HAPPINESS_PER_PET = 10.0
# Happiness wears off more slowly than hunger builds.
HAPPINESS_LOST_PER_HOUR = 1.0

# What you can do for a cat who's too full to eat. Labels live in the frontend.
INTERACTIONS = ("head_pat", "chin_scratch", "belly_rub", "ear_scritch", "brush")


@dataclass(frozen=True)
class Breed:
    key: str
    name: str
    description: str
    unlock_at: int  # total right answers needed
    hunger_per_hour: float
    fancy: bool = False


BREEDS: tuple[Breed, ...] = (
    # Starters
    Breed("nimbus", "Nimbus", "Silver tabby", 0, 2.0),
    Breed("mochi", "Mochi", "Round fluffy white loaf", 0, 1.5),
    Breed("biscuit", "Biscuit", "Orange tabby, always hungry", 0, 3.5),
    Breed("pebble", "Pebble", "Grey and white, big fluffy tail", 0, 2.0),
    Breed("toast", "Toast", "Tabby and white, loves lying down", 0, 1.5),
    # Unlocked by right answers
    Breed("pepper", "Pepper", "Tuxedo", 10, 2.0),
    Breed("nori", "Nori", "Calico", 20, 2.5),
    Breed("latte", "Latte", "Siamese", 35, 1.5),
    Breed("smoky", "Smoky", "Blue grey", 50, 2.0),
    Breed("kinako", "Kinako", "Shiba pup with a green collar", 65, 3.0),
    Breed("sky", "Sky", "Husky pup with blue eyes", 80, 2.5),
    Breed("bean", "Bean", "Floppy-eared puppy", 95, 3.0),
    Breed("waffle", "Waffle", "Corgi in a yellow bandana", 110, 3.5),
    Breed("dumpling", "Dumpling", "Round white puffball pup", 125, 1.5),
    # Fancy
    Breed("maple", "Maple", "Wears a red panda hood", 150, 2.5, fancy=True),
    Breed("yuzu", "Yuzu", "Soaking in a hot spring", 200, 1.0, fancy=True),
    Breed("chomp", "Chomp", "Wears a shark costume", 250, 3.0, fancy=True),
)
BY_KEY = {b.key: b for b in BREEDS}


@dataclass
class Result:
    kibble: int
    streak: int
    best_streak: int
    mood: str


def is_unlocked(breed: Breed, total_correct: int) -> bool:
    return total_correct >= breed.unlock_at


def newly_unlocked(before: int, after: int) -> list[Breed]:
    return [b for b in BREEDS if before < b.unlock_at <= after]


def decayed(fullness: float, since: datetime, now: datetime, hunger_per_hour: float) -> float:
    hours = max((now - since).total_seconds() / 3600, 0)
    return max(fullness - hours * hunger_per_hour, 0.0)


def is_full(fullness: float) -> bool:
    """Too full to eat: right answers earn her a pet instead of kibble."""
    return fullness >= FULL_AT


def resting_mood(fullness: float) -> str:
    if fullness < 25:
        return "hungry"
    if is_full(fullness):
        return "full"
    return "content"


def answer(streak: int, best_streak: int, correct: bool) -> Result:
    """A right answer earns kibble; a wrong one makes the cat sad but costs nothing."""
    if not correct:
        return Result(0, 0, best_streak, "sad")
    streak += 1
    kibble = 1 + (1 if streak % STREAK_BONUS_EVERY == 0 else 0)
    return Result(kibble, streak, max(best_streak, streak), "happy")


def feed(fullness: float, kibble: int) -> float:
    return min(fullness + kibble * FULLNESS_PER_KIBBLE, MAX_FULLNESS)


def happiness_now(happiness: float, since: datetime, now: datetime) -> float:
    return decayed(happiness, since, now, HAPPINESS_LOST_PER_HOUR)


def pet(happiness: float) -> float:
    return min(happiness + HAPPINESS_PER_PET, MAX_HAPPINESS)
