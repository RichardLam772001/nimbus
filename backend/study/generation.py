"""Sort uploaded material, then write questions from what was kept."""

import random
import re
from dataclasses import dataclass, field

from django.db import transaction

from . import llm, prompts
from .models import Deck, ExtractedPoint, Question, Source

# Roughly 15k tokens of material per sorting call keeps each reply well under the output cap.
CHUNK_CHARS = 60_000
CATEGORIES = {c for c, _ in ExtractedPoint.CATEGORIES if c}


@dataclass
class SourceInput:
    name: str
    kind: str
    text: str


@dataclass
class Plan:
    kept: list[dict] = field(default_factory=list)
    left_out: list[dict] = field(default_factory=list)


def chunk_sources(sources: list[SourceInput], limit: int = CHUNK_CHARS) -> list[list[tuple[str, str, str]]]:
    """Group sources into batches under `limit` chars, splitting long ones into parts."""
    pieces: list[tuple[str, str, str]] = []
    for s in sources:
        text = s.text.strip()
        if len(text) <= limit:
            pieces.append((s.name, s.kind, text))
            continue
        parts = [text[i : i + limit] for i in range(0, len(text), limit)]
        for n, part in enumerate(parts, start=1):
            pieces.append((f"{s.name} (part {n} of {len(parts)})", s.kind, part))

    batches: list[list[tuple[str, str, str]]] = []
    current: list[tuple[str, str, str]] = []
    size = 0
    for piece in pieces:
        if current and size + len(piece[2]) > limit:
            batches.append(current)
            current, size = [], 0
        current.append(piece)
        size += len(piece[2])
    if current:
        batches.append(current)
    return batches


def _text(value) -> str:
    return str(value).strip() if value is not None else ""


class ReplyError(ValueError):
    """A pasted reply that can't be turned into a study set. The message says how to fix it."""


def plan_from(reply: dict) -> Plan:
    plan = Plan()
    for item in reply.get("kept") or []:
        if isinstance(item, dict) and _text(item.get("point")):
            plan.kept.append(item)
    for item in reply.get("left_out") or []:
        if isinstance(item, dict) and _text(item.get("excerpt")):
            plan.left_out.append(item)
    return plan


def sort_material(sources: list[SourceInput]) -> Plan:
    plan = Plan()
    for batch in chunk_sources(sources):
        part = plan_from(llm.complete_json(prompts.EXTRACT_SYSTEM, prompts.extract_user(batch)))
        plan.kept += part.kept
        plan.left_out += part.left_out
    if not plan.kept:
        raise llm.LLMError("Nothing examinable was found in that material.")
    return plan


def clean_question(raw: dict, kinds: list[str], valid_ids: set[int], rng: random.Random) -> dict | None:
    """Validate one model-written question. Returns None when it can't be used."""
    kind = _text(raw.get("type"))
    prompt = _text(raw.get("prompt"))
    answer = _text(raw.get("answer"))
    if kind not in kinds or not prompt or not answer:
        return None
    ids = [i for i in raw.get("point_ids") or [] if isinstance(i, int) and i in valid_ids]
    q = {
        "kind": kind,
        "prompt": prompt,
        "answer": answer,
        "explanation": _text(raw.get("explanation")),
        "point_ids": ids,
        "choices": [],
        "accepted": [],
    }
    if kind == "mc":
        choices = [_text(c) for c in raw.get("choices") or [] if _text(c)]
        if len(choices) != 4 or len(set(choices)) != 4 or answer not in choices:
            return None
        rng.shuffle(choices)  # models tend to put the answer first
        q["choices"] = choices
    else:
        if prompt.count("____") != 1:
            return None
        q["accepted"] = [_text(a) for a in raw.get("accepted") or [] if _text(a)]
    return q


def clean_questions(raw: list, kinds: list[str], valid_ids: set[int], rng=None) -> list[dict]:
    rng = rng or random.Random()
    cleaned = [clean_question(q, kinds, valid_ids, rng) for q in raw or [] if isinstance(q, dict)]
    return [q for q in cleaned if q]


def write_questions(points: list[dict], count: int, kinds: list[str], rng=None) -> list[dict]:
    """points are the kept items from sort_material; ids are their 1-based positions."""
    listing = [(i, _text(p.get("topic")), _text(p.get("point"))) for i, p in enumerate(points, start=1)]
    reply = llm.complete_json(prompts.QUESTION_SYSTEM, prompts.question_user(listing, count, kinds))
    questions = clean_questions(reply.get("questions"), kinds, {i for i, _, _ in listing}, rng)
    if not questions:
        raise llm.LLMError("The model didn't write any usable questions. Try again.")
    return questions


def question_kinds(include_mc: bool, include_fill: bool) -> list[str]:
    kinds = [k for k, on in (("mc", include_mc), ("fill", include_fill)) if on]
    if not kinds:
        raise ValueError("Pick at least one question type.")
    return kinds


def build_deck(
    title: str,
    sources: list[SourceInput],
    include_mc: bool,
    include_fill: bool,
    count: int,
) -> Deck:
    """Make a study set with the app's own model calls."""
    kinds = question_kinds(include_mc, include_fill)
    plan = sort_material(sources)
    questions = write_questions(plan.kept, count, kinds)
    return save_deck(title, sources, include_mc, include_fill, plan, questions)


def read_reply(text: str, kinds: list[str]) -> tuple[Plan, list[dict]]:
    """Turn a reply pasted from ChatGPT (see prompts.chatgpt_prompt) into a plan and questions."""
    if not text.strip():
        raise ReplyError("Paste ChatGPT's reply first.")
    try:
        reply = llm.parse_json_reply(text)
    except llm.LLMError:
        raise ReplyError(
            "Couldn't find the study set in that reply. Paste ChatGPT's whole answer, including the "
            "```json block. If it stopped partway, ask it to \"continue the JSON\" and paste everything."
        ) from None

    plan = plan_from(reply)
    if not plan.kept:
        raise ReplyError("That reply has no kept points. Check you pasted the whole answer.")

    # Questions refer to kept points by "id" when ChatGPT gives one, otherwise by position.
    ids = {}
    for n, item in enumerate(plan.kept, start=1):
        given = item.get("id")
        ids[given if isinstance(given, int) else n] = n
    raw = reply.get("questions") or []
    for q in raw:
        if isinstance(q, dict):
            q["point_ids"] = [ids[i] for i in q.get("point_ids") or [] if i in ids]
    questions = clean_questions(raw, kinds, set(ids.values()))
    if not questions:
        raise ReplyError(
            "That reply has no usable questions. Multiple choice needs exactly 4 choices with the answer "
            "among them, and fill in the blank needs one ____ in the sentence."
        )
    return plan, questions


def build_deck_from_reply(
    title: str, sources: list[SourceInput], include_mc: bool, include_fill: bool, reply: str
) -> Deck:
    """Make a study set from a reply pasted from ChatGPT, with no API key involved."""
    plan, questions = read_reply(reply, question_kinds(include_mc, include_fill))
    return save_deck(title, sources, include_mc, include_fill, plan, questions)


def save_deck(
    title: str,
    sources: list[SourceInput],
    include_mc: bool,
    include_fill: bool,
    plan: Plan,
    questions: list[dict],
) -> Deck:
    """Store a study set. All model work is already done, so the transaction stays short."""
    with transaction.atomic():
        deck = Deck.objects.create(title=title, include_mc=include_mc, include_fill=include_fill)
        Source.objects.bulk_create(
            [Source(deck=deck, name=s.name, kind=s.kind, text=s.text) for s in sources]
        )
        order = 0
        kept: list[ExtractedPoint] = []
        for item in plan.kept:
            order += 1
            kept.append(
                ExtractedPoint.objects.create(
                    deck=deck,
                    kept=True,
                    point=_text(item.get("point")),
                    excerpt=_text(item.get("excerpt")),
                    source_name=_text(item.get("source")),
                    topic=_text(item.get("topic"))[:120],
                    order=order,
                )
            )
        for item in plan.left_out:
            order += 1
            category = _text(item.get("category"))
            ExtractedPoint.objects.create(
                deck=deck,
                kept=False,
                excerpt=_text(item.get("excerpt")),
                source_name=_text(item.get("source")),
                reason=_text(item.get("reason")),
                category=category if category in CATEGORIES else "filler",
                order=order,
            )

        for n, q in enumerate(questions, start=1):
            linked = [kept[i - 1] for i in q["point_ids"]]
            question = Question.objects.create(
                deck=deck,
                kind=q["kind"],
                prompt=q["prompt"],
                choices=q["choices"],
                answer=q["answer"],
                accepted_answers=q["accepted"],
                explanation=q["explanation"],
                topic=linked[0].topic if linked else "",
                order=n,
            )
            question.points.set(linked)
    return deck


_GUIDE_FENCE = re.compile(r"```(?:markdown|md)?\s*\n(.*?)\n?```", re.DOTALL | re.IGNORECASE)
MAX_GUIDE_CHARS = 200_000


def clean_guide(text: str) -> str:
    """Take the study guide out of a pasted ChatGPT reply: the fenced block if there is one."""
    text = (text or "").strip()
    match = _GUIDE_FENCE.search(text)
    if match:
        text = match.group(1).strip()
    if not text:
        raise ReplyError("Paste the study guide first.")
    if len(text) > MAX_GUIDE_CHARS:
        raise ReplyError("That study guide is too long to save. Split the material into smaller study sets.")
    return text


def write_guide(sources: list[SourceInput]) -> str:
    """Write a study guide with the app's own model."""
    text = llm.complete_text(
        prompts.GUIDE_SYSTEM, prompts.guide_user([(s.name, s.kind, s.text) for s in sources])
    )
    try:
        return clean_guide(text)
    except ReplyError as exc:
        raise llm.LLMError(str(exc)) from exc


# ---- More questions for an existing study set ----

MAX_MORE = 30


def kept_points(deck: Deck) -> list[ExtractedPoint]:
    return list(deck.points.filter(kept=True).order_by("order", "id"))


def point_listing(points: list[ExtractedPoint]) -> list[tuple[int, str, str]]:
    """Kept points numbered from 1, as the more-questions prompt shows them."""
    return [(n, p.topic, p.point) for n, p in enumerate(points, start=1)]


def deck_kinds(deck: Deck) -> list[str]:
    return question_kinds(deck.include_mc, deck.include_fill)


def _same_question(prompt: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", prompt.lower()).strip()


def read_more_reply(text: str, kinds: list[str], valid_ids: set[int]) -> list[dict]:
    """Questions from ChatGPT's reply to prompts.chatgpt_more_prompt."""
    if not text.strip():
        raise ReplyError("Paste ChatGPT's reply first.")
    try:
        reply = llm.parse_json_reply(text)
    except llm.LLMError:
        raise ReplyError(
            "Couldn't find the questions in that reply. Paste ChatGPT's whole answer, including the ```json block."
        ) from None
    questions = clean_questions(reply.get("questions"), kinds, valid_ids)
    if not questions:
        raise ReplyError(
            "That reply has no usable questions. Multiple choice needs exactly 4 choices with the answer "
            "among them, and fill in the blank needs one ____ in the sentence."
        )
    return questions


def add_questions(deck: Deck, questions: list[dict]) -> int:
    """Append new questions to a study set, skipping any it already has. Returns how many were added."""
    points = kept_points(deck)
    seen = {_same_question(q.prompt) for q in deck.questions.all()}
    order = max((q.order for q in deck.questions.all()), default=0)
    added = 0
    with transaction.atomic():
        for q in questions:
            same = _same_question(q["prompt"])
            if same in seen:
                continue
            seen.add(same)
            order += 1
            linked = [points[i - 1] for i in q["point_ids"] if 0 < i <= len(points)]
            question = Question.objects.create(
                deck=deck,
                kind=q["kind"],
                prompt=q["prompt"],
                choices=q["choices"],
                answer=q["answer"],
                accepted_answers=q["accepted"],
                explanation=q["explanation"],
                topic=linked[0].topic if linked else "",
                order=order,
            )
            question.points.set(linked)
            added += 1
    return added


def write_more_questions(deck: Deck, count: int) -> list[dict]:
    """Write more questions with the app's own model (needs an API key)."""
    listing = point_listing(kept_points(deck))
    existing = [q.prompt for q in deck.questions.all()]
    kinds = deck_kinds(deck)
    reply = llm.complete_json(prompts.QUESTION_SYSTEM, prompts.more_questions_user(listing, existing, count, kinds))
    questions = clean_questions(reply.get("questions"), kinds, {i for i, _, _ in listing})
    if not questions:
        raise llm.LLMError("The model didn't write any usable questions. Try again.")
    return questions
