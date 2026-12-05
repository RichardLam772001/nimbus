import re
import unicodedata
from difflib import SequenceMatcher

_ARTICLES = re.compile(r"^(the|a|an)\s+")
_NON_WORD = re.compile(r"[^\w\s.%-]")


def normalize(text: str) -> str:
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode()
    text = _NON_WORD.sub("", text.lower()).strip().rstrip(".")
    text = _ARTICLES.sub("", text)
    return re.sub(r"\s+", " ", text)


def fill_is_correct(given: str, answer: str, accepted: list[str]) -> bool:
    guess = normalize(given)
    if not guess:
        return False
    for candidate in [answer, *accepted]:
        target = normalize(candidate)
        if guess == target:
            return True
        # Forgive a small typo in longer answers, never in short ones or numbers.
        if len(target) >= 6 and not any(c.isdigit() for c in target):
            if SequenceMatcher(None, guess, target).ratio() >= 0.88:
                return True
    return False


def mc_is_correct(given: str, answer: str) -> bool:
    return given.strip() == answer.strip()
