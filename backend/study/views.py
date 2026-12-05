import os

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from . import cat as cat_rules
from . import generation, grading, llm, parsing, prompts
from .models import Cat, Deck, Progress, Question

MAX_TOTAL_CHARS = 600_000
MIN_QUESTIONS, MAX_QUESTIONS = 5, 60


def _truthy(value) -> bool:
    return str(value).lower() in {"1", "true", "on", "yes"}


def progress_payload(progress: Progress) -> dict:
    return {
        "kibble_total": progress.kibble_total,
        "streak": progress.streak,
        "best_streak": progress.best_streak,
        "total_correct": progress.total_correct,
        "total_wrong": progress.total_wrong,
        "active_cat": progress.active_cat,
        "pets_banked": progress.pets_banked,
    }


def sync_cats(progress: Progress) -> dict[str, Cat]:
    """Make sure every unlocked breed has a Cat row; return them by key."""
    cats = {c.key: c for c in Cat.objects.all()}
    for breed in cat_rules.BREEDS:
        if breed.key not in cats and cat_rules.is_unlocked(breed, progress.total_correct):
            cats[breed.key] = Cat.objects.create(
                key=breed.key,
                name=breed.name,
                fullness=cat_rules.STARTING_FULLNESS,
                happiness=cat_rules.STARTING_HAPPINESS,
            )
    return cats


def cat_payload(breed: cat_rules.Breed, cat: Cat | None, mood: str | None = None) -> dict:
    data = {
        "key": breed.key,
        "description": breed.description,
        "unlock_at": breed.unlock_at,
        "fancy": breed.fancy,
        "unlocked": cat is not None,
        "name": breed.name,
        "fullness": None,
        "mood": "locked",
        "kibble_eaten": 0,
        "happiness": None,
        "pets": 0,
    }
    if cat is not None:
        now = timezone.now()
        fullness = cat_rules.decayed(cat.fullness, cat.updated_at, now, breed.hunger_per_hour)
        data.update(
            name=cat.name,
            fullness=round(fullness, 1),
            mood=mood or cat_rules.resting_mood(fullness),
            kibble_eaten=cat.kibble_eaten,
            happiness=round(cat_rules.happiness_now(cat.happiness, cat.happy_at, now), 1),
            pets=cat.pets,
        )
    return data


def settle(cat: Cat, breed: cat_rules.Breed, now) -> None:
    """Write how hungry and how happy she is right now, so either can change from here."""
    cat.fullness = cat_rules.decayed(cat.fullness, cat.updated_at, now, breed.hunger_per_hour)
    cat.happiness = cat_rules.happiness_now(cat.happiness, cat.happy_at, now)
    cat.updated_at = cat.happy_at = now


def cats_payload(progress: Progress) -> dict:
    cats = sync_cats(progress)
    if progress.active_cat not in cats:
        progress.active_cat = "nimbus"
        progress.save(update_fields=["active_cat"])
    return {
        "progress": progress_payload(progress),
        "cats": [cat_payload(b, cats.get(b.key)) for b in cat_rules.BREEDS],
    }


def question_payload(q: Question) -> dict:
    return {
        "id": q.id,
        "kind": q.kind,
        "prompt": q.prompt,
        "choices": q.choices,
        "answer": q.answer,
        "explanation": q.explanation,
        "topic": q.topic,
        "times_seen": q.times_seen,
        "times_correct": q.times_correct,
    }


def deck_summary(deck: Deck) -> dict:
    def counted(attr: str, queryset) -> int:
        # The list view annotates counts; the detail view counts directly.
        return getattr(deck, attr) if hasattr(deck, attr) else queryset.count()

    return {
        "id": deck.id,
        "title": deck.title,
        "created_at": deck.created_at.isoformat(),
        "include_mc": deck.include_mc,
        "include_fill": deck.include_fill,
        "question_count": counted("question_count", deck.questions),
        "kept_count": counted("kept_count", deck.points.filter(kept=True)),
        "left_out_count": counted("left_out_count", deck.points.filter(kept=False)),
    }


def deck_detail(deck: Deck) -> dict:
    data = deck_summary(deck)
    data["guide"] = deck.guide
    data["sources"] = [
        {"id": s.id, "name": s.name, "kind": s.kind, "chars": len(s.text)} for s in deck.sources.all()
    ]
    data["points"] = [
        {
            "id": p.id,
            "kept": p.kept,
            "point": p.point,
            "excerpt": p.excerpt,
            "source": p.source_name,
            "topic": p.topic,
            "reason": p.reason,
            "category": p.category,
        }
        for p in deck.points.all()
    ]
    data["questions"] = [question_payload(q) for q in deck.questions.all()]
    return data


SOURCE_KINDS = {"notes", "slides", "transcript", "reading"}


def read_options(request) -> dict | Response:
    """Title, question types and question count, shared by every way of making a study set."""
    include_mc = _truthy(request.data.get("include_mc", "true"))
    include_fill = _truthy(request.data.get("include_fill", "true"))
    if not (include_mc or include_fill):
        return Response({"detail": "Turn on at least one question type."}, status=400)
    try:
        count = int(request.data.get("count", 20))
    except (TypeError, ValueError):
        count = 20
    return {
        "title": str(request.data.get("title", "")).strip()[:200],
        "include_mc": include_mc,
        "include_fill": include_fill,
        "count": max(MIN_QUESTIONS, min(MAX_QUESTIONS, count)),
    }


def read_sources(request) -> list[generation.SourceInput] | Response:
    """Uploaded files and pasted text, turned into plain text."""
    sources: list[generation.SourceInput] = []
    for upload in request.FILES.getlist("files"):
        try:
            text = parsing.extract_text(upload.name, upload.read(), transcribe=llm.transcribe)
        except parsing.UnsupportedFile as exc:
            return Response({"detail": str(exc)}, status=400)
        except llm.LLMError as exc:
            return Response({"detail": str(exc)}, status=502)
        except Exception:
            return Response({"detail": f"{upload.name}: couldn't read this file."}, status=400)
        if text.strip():
            sources.append(generation.SourceInput(upload.name, parsing.guess_kind(upload.name), text))

    pasted = str(request.data.get("pasted_text", "")).strip()
    if pasted:
        kind = str(request.data.get("pasted_kind", "notes"))
        sources.append(generation.SourceInput("Pasted text", kind if kind in SOURCE_KINDS else "notes", pasted))

    if not sources:
        return Response({"detail": "Add a file or paste some text first."}, status=400)
    if sum(len(s.text) for s in sources) > MAX_TOTAL_CHARS:
        return Response(
            {"detail": "That's more than about 150 pages of text. Split it into smaller study sets."}, status=400
        )
    return sources


def llm_configured() -> bool:
    """Whether the app can call a model itself. Without a key, study sets are made through ChatGPT."""
    provider_keys = ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "MISTRAL_API_KEY", "GROQ_API_KEY")
    return bool(settings.LLM_API_KEY or any(os.environ.get(k) for k in provider_keys))


class HealthView(APIView):
    def get(self, request):
        return Response(
            {
                "ok": True,
                "model": settings.LLM_MODEL,
                "llm_configured": llm_configured(),
                "access_code_required": bool(settings.ACCESS_CODE),
            }
        )


class CatListView(APIView):
    def get(self, request):
        return Response(cats_payload(Progress.load()))


class CatDetailView(APIView):
    def patch(self, request, key: str):
        """Rename a cat."""
        cat = sync_cats(Progress.load()).get(key)
        if cat is None:
            return Response({"detail": "That cat isn't unlocked yet."}, status=404)
        name = str(request.data.get("name", "")).strip()[:40]
        if not name:
            return Response({"detail": "Give her a name."}, status=400)
        cat.name = name
        cat.save(update_fields=["name"])
        return Response(cats_payload(Progress.load()))


class FeedNextView(APIView):
    def post(self, request, key: str):
        """Choose which cat your right answers feed."""
        progress = Progress.load()
        if key not in sync_cats(progress):
            return Response({"detail": "That cat isn't unlocked yet."}, status=400)
        progress.active_cat = key
        progress.save(update_fields=["active_cat"])
        return Response(cats_payload(progress))


class PetView(APIView):
    def post(self, request, key: str):
        """Spend a pet you earned on a head pat, chin scratch, belly rub and so on."""
        kind = str(request.data.get("kind", ""))
        if kind not in cat_rules.INTERACTIONS:
            return Response({"detail": "She doesn't know that one."}, status=400)
        with transaction.atomic():
            progress = Progress.objects.select_for_update().get(pk=Progress.load().pk)
            cat = sync_cats(progress).get(key)
            if cat is None:
                return Response({"detail": "That cat isn't unlocked yet."}, status=400)
            if progress.pets_banked < 1:
                return Response({"detail": "Answer a question right to earn another pet."}, status=400)
            breed = cat_rules.BY_KEY[cat.key]
            settle(cat, breed, timezone.now())
            cat.happiness = cat_rules.pet(cat.happiness)
            cat.pets += 1
            cat.save()
            progress.pets_banked -= 1
            progress.save(update_fields=["pets_banked"])
        return Response(
            {"kind": kind, "cat": cat_payload(breed, cat, mood="happy"), "progress": progress_payload(progress)}
        )


class DeckListView(APIView):
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        decks = Deck.objects.annotate(
            question_count=Count("questions", distinct=True),
            kept_count=Count("points", filter=Q(points__kept=True), distinct=True),
            left_out_count=Count("points", filter=Q(points__kept=False), distinct=True),
        )
        return Response([deck_summary(d) for d in decks])

    def post(self, request):
        """Make a study set with the app's own model (needs an API key)."""
        options = read_options(request)
        if isinstance(options, Response):
            return options
        sources = read_sources(request)
        if isinstance(sources, Response):
            return sources
        if not options["title"]:
            return Response({"detail": "Give the study set a name."}, status=400)
        try:
            deck = generation.build_deck(
                options["title"], sources, options["include_mc"], options["include_fill"], options["count"]
            )
        except llm.LLMError as exc:
            return Response({"detail": str(exc)}, status=502)
        return Response(deck_detail(deck), status=status.HTTP_201_CREATED)


class DeckPromptView(APIView):
    """Build one prompt to paste into ChatGPT, so no API key is needed."""

    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def post(self, request):
        options = read_options(request)
        if isinstance(options, Response):
            return options
        sources = read_sources(request)
        if isinstance(sources, Response):
            return sources
        kinds = generation.question_kinds(options["include_mc"], options["include_fill"])
        prompt = prompts.chatgpt_prompt([(s.name, s.kind, s.text) for s in sources], options["count"], kinds)
        return Response(
            {
                "prompt": prompt,
                "chars": len(prompt),
                "sources": [{"name": s.name, "kind": s.kind, "text": s.text} for s in sources],
            }
        )


class DeckImportView(APIView):
    """Make a study set from ChatGPT's reply to the prompt from DeckPromptView."""

    def post(self, request):
        options = read_options(request)
        if isinstance(options, Response):
            return options
        if not options["title"]:
            return Response({"detail": "Give the study set a name."}, status=400)
        sources = [
            generation.SourceInput(
                str(s.get("name", "Source"))[:255],
                s.get("kind") if s.get("kind") in SOURCE_KINDS else "notes",
                str(s.get("text", "")),
            )
            for s in request.data.get("sources") or []
            if isinstance(s, dict) and str(s.get("text", "")).strip()
        ]
        if not sources:
            return Response({"detail": "The material is missing. Go back and add it again."}, status=400)
        try:
            deck = generation.build_deck_from_reply(
                options["title"], sources, options["include_mc"], options["include_fill"],
                str(request.data.get("reply", "")),
            )
        except generation.ReplyError as exc:
            return Response({"detail": str(exc)}, status=400)
        return Response(deck_detail(deck), status=status.HTTP_201_CREATED)


class DeckDetailView(APIView):
    def get(self, request, pk: int):
        return Response(deck_detail(get_object_or_404(Deck, pk=pk)))

    def delete(self, request, pk: int):
        get_object_or_404(Deck, pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


def deck_sources(deck: Deck) -> list[generation.SourceInput]:
    return [generation.SourceInput(s.name, s.kind, s.text) for s in deck.sources.all()]


class GuidePromptView(APIView):
    """The prompt to paste into ChatGPT to write a study set's study guide."""

    def get(self, request, pk: int):
        deck = get_object_or_404(Deck, pk=pk)
        sources = deck_sources(deck)
        if not sources:
            return Response({"detail": "This study set has no material to make a guide from."}, status=400)
        prompt = prompts.chatgpt_guide_prompt([(s.name, s.kind, s.text) for s in sources])
        return Response({"prompt": prompt, "chars": len(prompt)})


class GuideView(APIView):
    def put(self, request, pk: int):
        """Save a study guide pasted from ChatGPT."""
        deck = get_object_or_404(Deck, pk=pk)
        try:
            deck.guide = generation.clean_guide(str(request.data.get("guide", "")))
        except generation.ReplyError as exc:
            return Response({"detail": str(exc)}, status=400)
        deck.save(update_fields=["guide"])
        return Response(deck_detail(deck))

    def post(self, request, pk: int):
        """Write the study guide with the app's own model (needs an API key)."""
        deck = get_object_or_404(Deck, pk=pk)
        sources = deck_sources(deck)
        if not sources:
            return Response({"detail": "This study set has no material to make a guide from."}, status=400)
        try:
            deck.guide = generation.write_guide(sources)
        except llm.LLMError as exc:
            return Response({"detail": str(exc)}, status=502)
        deck.save(update_fields=["guide"])
        return Response(deck_detail(deck))


def read_count(request, default: int = 10) -> int:
    try:
        count = int(request.query_params.get("count") or request.data.get("count") or default)
    except (TypeError, ValueError):
        count = default
    return max(1, min(generation.MAX_MORE, count))


def more_questions_setup(pk: int):
    deck = get_object_or_404(Deck, pk=pk)
    listing = generation.point_listing(generation.kept_points(deck))
    if not listing:
        return deck, None, Response({"detail": "This study set has no kept points to write questions from."}, status=400)
    return deck, listing, None


class MoreQuestionsPromptView(APIView):
    """The prompt to paste into ChatGPT for more questions in a study set."""

    def get(self, request, pk: int):
        deck, listing, error = more_questions_setup(pk)
        if error:
            return error
        existing = [q.prompt for q in deck.questions.all()]
        prompt = prompts.chatgpt_more_prompt(listing, existing, read_count(request), generation.deck_kinds(deck))
        return Response({"prompt": prompt, "chars": len(prompt)})


class MoreQuestionsView(APIView):
    def put(self, request, pk: int):
        """Add the questions from ChatGPT's reply to the study set."""
        deck, listing, error = more_questions_setup(pk)
        if error:
            return error
        try:
            questions = generation.read_more_reply(
                str(request.data.get("reply", "")), generation.deck_kinds(deck), {i for i, _, _ in listing}
            )
        except generation.ReplyError as exc:
            return Response({"detail": str(exc)}, status=400)
        added = generation.add_questions(deck, questions)
        return Response({"added": added, "deck": deck_detail(deck)})

    def post(self, request, pk: int):
        """Write more questions with the app's own model (needs an API key)."""
        deck, _, error = more_questions_setup(pk)
        if error:
            return error
        try:
            questions = generation.write_more_questions(deck, read_count(request))
        except llm.LLMError as exc:
            return Response({"detail": str(exc)}, status=502)
        added = generation.add_questions(deck, questions)
        return Response({"added": added, "deck": deck_detail(deck)})


class AnswerView(APIView):
    def post(self, request, pk: int):
        given = str(request.data.get("answer", ""))
        with transaction.atomic():
            question = get_object_or_404(Question.objects.select_for_update(), pk=pk)
            if question.kind == "mc":
                correct = grading.mc_is_correct(given, question.answer)
            else:
                correct = grading.fill_is_correct(given, question.answer, question.accepted_answers)

            question.times_seen += 1
            question.times_correct += int(correct)
            question.save(update_fields=["times_seen", "times_correct"])

            progress = Progress.objects.select_for_update().get(pk=Progress.load().pk)
            before = progress.total_correct
            result = cat_rules.answer(progress.streak, progress.best_streak, correct)
            progress.streak = result.streak
            progress.best_streak = result.best_streak
            progress.kibble_total += result.kibble
            progress.total_correct += int(correct)
            progress.total_wrong += int(not correct)
            progress.save()

            cats = sync_cats(progress)
            cat = cats.get(progress.active_cat) or cats["nimbus"]
            breed = cat_rules.BY_KEY[cat.key]
            settle(cat, breed, timezone.now())
            # A full cat can't eat any more: what she'd have eaten becomes pets instead.
            pets_earned = result.kibble if correct and cat_rules.is_full(cat.fullness) else 0
            kibble = 0 if pets_earned else result.kibble
            cat.fullness = cat_rules.feed(cat.fullness, kibble)
            cat.kibble_eaten += kibble
            cat.save()
            progress.kibble_total -= result.kibble - kibble
            progress.pets_banked += pets_earned
            progress.save(update_fields=["kibble_total", "pets_banked"])

        return Response(
            {
                "correct": correct,
                "answer": question.answer,
                "explanation": question.explanation,
                "kibble_earned": kibble,
                "pets_earned": pets_earned,
                "cat": cat_payload(breed, cat, mood=result.mood),
                "progress": progress_payload(progress),
                "unlocked": [
                    cat_payload(b, cats.get(b.key)) for b in cat_rules.newly_unlocked(before, progress.total_correct)
                ],
            }
        )
