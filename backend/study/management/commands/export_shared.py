from django.core.management.base import BaseCommand

from study.frontend_export import SHARED_PATH, shared_json


class Command(BaseCommand):
    help = "Write frontend/src/local/shared.json (cat roster and ChatGPT prompt) for the browser-only build."

    def handle(self, *args, **options):
        SHARED_PATH.parent.mkdir(parents=True, exist_ok=True)
        SHARED_PATH.write_text(shared_json())
        self.stdout.write(f"wrote {SHARED_PATH}")
