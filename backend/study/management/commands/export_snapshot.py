import json

from django.core.management.base import BaseCommand
from django.utils import timezone

from study import cat as cat_rules
from study.frontend_export import FRONTEND_LOCAL
from study.models import Cat, Deck, Progress
from study.views import deck_detail, progress_payload


class Command(BaseCommand):
    help = "Export the database (study sets, progress, cats) to frontend/src/local/snapshot.json, the starting data for the browser-only build."

    def handle(self, *args, **options):
        decks = []
        for deck in Deck.objects.all().order_by("id"):
            data = deck_detail(deck)
            accepted = {q.id: q.accepted_answers for q in deck.questions.all()}
            for q in data["questions"]:
                q["accepted"] = accepted[q["id"]]
            texts = {s.id: s.text for s in deck.sources.all()}
            for s in data["sources"]:
                s["text"] = texts[s["id"]]
            decks.append(data)

        now = timezone.now()
        cats = {}
        for c in Cat.objects.all():
            breed = cat_rules.BY_KEY.get(c.key)
            if breed:
                fullness = cat_rules.decayed(c.fullness, c.updated_at, now, breed.hunger_per_hour)
                cats[c.key] = {"name": c.name, "fullness": round(fullness, 2), "kibble_eaten": c.kibble_eaten}

        snapshot = {
            "version": 1,
            "exported_at": now.isoformat(),
            "progress": progress_payload(Progress.load()),
            "cats": cats,
            "decks": decks,
        }
        path = FRONTEND_LOCAL / "snapshot.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(snapshot, indent=2, ensure_ascii=False) + "\n")
        self.stdout.write(f"wrote {path}: {len(decks)} study sets, {len(cats)} cats")
