# Ports: frontend 5317, API 8417 (both unused by anything else on the dev machine).
VENV := backend/.venv
PY := $(VENV)/bin/python

.PHONY: setup dev api web test test-api test-web test-e2e sprites sprites-preview import-sprite pages pages-preview snapshot

setup:
	cd backend && (command -v uv >/dev/null && uv venv .venv --python 3.12 || python3 -m venv .venv)
	cd backend && (command -v uv >/dev/null && uv pip install --python .venv/bin/python -r requirements-dev.txt || .venv/bin/pip install -r requirements-dev.txt)
	cd backend && [ -f .env ] || cp .env.example .env
	cd backend && .venv/bin/python manage.py migrate
	cd frontend && npm install && npx playwright install chromium

dev:
	$(MAKE) -j2 api web

api:
	cd backend && .venv/bin/python manage.py runserver 8417

web:
	cd frontend && npm run dev

test: test-api test-web test-e2e

test-api:
	cd backend && .venv/bin/pytest -q

test-web:
	cd frontend && npx tsc -b && npm test

test-e2e:
	cd frontend && npx playwright test

sprites:
	cd frontend && uv run --with pillow python scripts/cat_poses.py

sprites-preview:
	cd frontend && uv run --with pillow python scripts/cat_poses.py cat-poses-preview.png

# make import-sprite IMAGE=path/to/sprite.png NAME=mochi
import-sprite:
	cd frontend && uv run --with pillow python scripts/import_sprite.py "$(abspath $(IMAGE))" scripts/sprites/$(NAME).txt

# The browser-only version (GitHub Pages): data in localStorage, questions via ChatGPT.
pages:
	cd frontend && npm run build:pages

pages-preview: pages
	cd frontend && npx vite preview --port 5318 --base /nimbus/

# Copy the current database into the browser version's starting data.
snapshot:
	cd backend && .venv/bin/python manage.py export_snapshot
