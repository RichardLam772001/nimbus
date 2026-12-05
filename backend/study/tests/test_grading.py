import pytest

from study.grading import fill_is_correct, mc_is_correct, normalize


def test_normalize_drops_case_articles_and_punctuation():
    assert normalize("  The Mitochondria! ") == "mitochondria"


@pytest.mark.parametrize(
    "given,ok",
    [
        ("mitochondria", True),
        ("Mitochondria.", True),
        ("the mitochondria", True),
        ("mitochondira", True),  # small typo in a long word
        ("ribosome", False),
        ("", False),
    ],
)
def test_fill_answers(given, ok):
    assert fill_is_correct(given, "mitochondria", []) is ok


def test_fill_accepts_listed_alternatives():
    assert fill_is_correct("ATP", "adenosine triphosphate", ["ATP"])


def test_fill_numbers_must_match_exactly():
    assert not fill_is_correct("1945", "1944", [])
    assert fill_is_correct("9.8", "9.8", [])


def test_short_answers_get_no_typo_allowance():
    assert not fill_is_correct("DNB", "DNA", [])


def test_mc_compares_choice_text():
    assert mc_is_correct("Paris ", "Paris")
    assert not mc_is_correct("Lyon", "Paris")
