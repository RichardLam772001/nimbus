# Nimbus

A study app. Upload lecture slides, notes, readings and lecture recordings. Nimbus keeps only what you need for the exam, shows you what it left out and why, and turns the rest into multiple choice and fill-in-the-blank questions.

Every right answer feeds one of your animated pixel cats. You pick which one. She gets happy and her bowl fills. A wrong answer makes her a little sad, but it doesn't cost her any food. Each cat gets hungry at her own pace, and answering more questions right unlocks new cats, ending with three in costumes.

- **Frontend:** Vite, React 19, TypeScript, React Router. Plain CSS, no UI kit. Runs on `http://localhost:5317`.
- **Backend:** Django 6 with Django REST Framework. Runs on `http://localhost:8417`. Uses SQLite locally and Postgres on Render.
- **LLM:** [LiteLLM](https://docs.litellm.ai/), so any provider works. The default is `anthropic/claude-opus-5-5`.
- **Tests:** pytest (backend), Vitest with Testing Library (frontend unit), Playwright (end to end, desktop and mobile).

The ports were picked because nothing else on the dev machine uses them (3000, 5000, 8000 and 8080 were all taken).

**Live version:** https://richardlam772001.github.io/nimbus/. This is the browser-only build. It needs no server and no API key.

## Two versions, one UI

| | Full app | Browser-only (GitHub Pages) |
| --- | --- | --- |
| Data | Django API with SQLite or Postgres | `localStorage` in your browser |
| Making questions | With ChatGPT (copy and paste), or in the app with an API key | With ChatGPT (copy and paste) |
| Uploads | PDF, PowerPoint, Word, text, captions, audio | Text and caption files, or pasted text |
| Build | `npm run build` | `npm run build:pages` (`VITE_DATA=local`) |

- **Same UI:** both versions run the same React code. `src/api.ts` picks the data source when the app is built. `src/local/localApi.ts` answers every API call from `localStorage`, including grading, feeding, unlocks, the ChatGPT prompt and reading pasted replies.
- **Shared logic:** the cat roster and the exact ChatGPT prompt text come from the backend. `python manage.py export_shared` writes them to `src/local/shared.json`, and a backend test fails if that file is out of date.
- **Starting data:** on first visit, the browser version loads `src/local/snapshot.json`, a copy of the server database written by `make snapshot` (`python manage.py export_snapshot`). Without that file it starts empty. "Reset to starting data" at the bottom of the page clears local changes.
- **Deploying:** `.github/workflows/pages.yml` tests, builds and deploys the browser version on every push to `main`. The build copies `index.html` to `404.html` so links like `/nimbus/decks/1` work on Pages.
- **Previewing locally:** `make pages-preview` serves the Pages build at http://localhost:5318/nimbus/, and `npm run dev:local` runs the browser version with hot reload.

## Run it locally

You need Python 3.12, Node 20 or newer, and optionally [uv](https://docs.astral.sh/uv/).

```sh
make setup              # venv, Python and npm packages, Playwright's Chromium, SQLite migration, backend/.env
# Put your key in backend/.env:  LLM_API_KEY=...
make dev                # API on :8417 and web on :5317
```

Open http://localhost:5317. In development, Vite proxies `/api` to the Django server, so no CORS setup is needed.

To run the two servers separately, use `make api` and `make web`.

## Configuration

Backend settings live in environment variables. Locally, `backend/.env` is read automatically; see `backend/.env.example`.

| Variable | What it does |
| --- | --- |
| `LLM_MODEL` | Any LiteLLM model string, such as `anthropic/claude-opus-5-5`, `openai/gpt-5` or `gemini/gemini-2.5-pro`. |
| `LLM_API_KEY` | Optional. Key for that provider. Without any key, make study sets through ChatGPT. You can leave it empty and set the provider's own variable (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, ...) instead. |
| `TRANSCRIPTION_MODEL`, `TRANSCRIPTION_API_KEY` | Used only for audio uploads. The default `whisper-1` needs an OpenAI key. Without one, upload `.vtt`/`.srt` captions or paste a transcript instead. |
| `ACCESS_CODE` | When set, the app asks for this code before it can be used. Set it on any public deployment so strangers can't spend your LLM credits. |
| `DATABASE_URL` | Empty means SQLite. On Render it comes from the Postgres database. |
| `CORS_ALLOWED_ORIGINS` | Comma-separated frontend origins allowed to call the API. |
| `DJANGO_SECRET_KEY`, `DJANGO_DEBUG`, `DJANGO_ALLOWED_HOSTS` | Standard Django settings. |
| `LLM_TIMEOUT_SECONDS` | Per-call timeout. Default 300. |

Frontend: `VITE_API_URL` is the backend's URL. Leave it empty locally.

## Two ways to make questions

- **With ChatGPT (no API key):** the app builds one complete prompt and you paste it into ChatGPT. The prompt contains the rules for what to keep and leave out, the question rules, the exact JSON reply format, and your material as plain text. Paste ChatGPT's whole reply back into the app and it becomes a study set. This is the default when no key is set.
  - Replies are parsed leniently: extra chat text and ```json fences are fine.
  - The reply goes through the same checks as the app's own generation, and malformed questions are dropped.
  - If the reply can't be used, the error says what to do, for example asking ChatGPT to continue a JSON answer that stopped partway.
- **In the app (needs a key):** set `LLM_API_KEY`, or a provider's own key variable, and the app calls the model itself through LiteLLM. `GET /api/health` reports `llm_configured`, and the form only enables this option when a key is set.

## More questions

The **Questions** tab has **More questions**, which adds questions to a study set you already have. It's the same round trip: copy a prompt into ChatGPT, paste the reply back. You pick how many (5 to 20).

- The prompt (`prompts.chatgpt_more_prompt`) has the question rules, the set's kept study points (numbered), and every question the set already has, with the instruction not to repeat or reword them.
- ChatGPT replies with `{"questions": [...]}` in a ```json block. Its questions go through the same checks as always, and only the question types the set uses are kept.
- Repeats are skipped when they're added: a question whose wording matches one the set has (ignoring case and punctuation) isn't added twice. If everything was a repeat, the dialog says so and stays open.
- With an API key, **Write them in the app** does it without ChatGPT.

## Study guides

Each study set has a **Study guide** tab: the material with the filler cut out, holding only what you need to learn it. It's organised by topic, with key terms in bold, and ends with a quick review.

- **Same rules as questions.** It uses the same keep and leave-out rules as question sorting. `prompts.DECIDE_RULES` is shared, so tangents, logistics, repeats and anything the professor excluded are cut the same way.
- **With ChatGPT:** copy the prompt, paste the reply. Only the ```markdown block is kept, so ChatGPT's "Here's your guide!" chatter is dropped.
- **In the app:** with an API key, the full app can write the guide itself (`POST /api/decks/:id/guide`).
- **Display:** guides are stored as Markdown and shown by a small renderer (`components/Markdown.tsx`) that builds React elements directly, so pasted text can never inject HTML. Printing the page prints just the guide.

## Reading the guide aloud

The study guide has a player: **Read aloud**, pause and resume, back and next, stop, speed, and a choice of speaker. It reads one part at a time (a heading, a paragraph, or a list item with its sub-points) and highlights the part being read, scrolling it into view.

The guide is folded into sections (`guideSections` in `Markdown.tsx`): each opens and closes on its own, and its **Play** button reads just that section and stops. Sections start at the highest heading level that's used more than once, so a lone title stays on top. One of the unlocked cats sits at the end of each section with something encouraging to say, cheers when the section has been read to the end, and says something new when petted.

Text is cleaned up before it's spoken (`spokenText`): formatting marks and heading numbers ("1. Overview" is read "Overview", not "one dot overview") are dropped, symbols like → and & are said as words, and e.g., i.e. and vs. are expanded.

There are two voices, and both are free and work in the GitHub Pages version:

- **Built-in (the default).** The voices that come with the browser and operating system (the Web Speech API). Instant, offline, and nothing to download. Quality depends on the device: good on Mac, iPhone and Edge, plainer elsewhere. Text is spoken a sentence at a time, which avoids Chrome's habit of cutting off long speech after about 15 seconds.
- **Natural (opt in).** [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), an Apache-2.0 speech model, run in the browser by [kokoro-js](https://www.npmjs.com/package/kokoro-js). Nothing is downloaded until someone presses **Download natural voice**. Then their browser fetches the 92 MB model (8-bit) from Hugging Face, plus a 21 MB speech runtime served from this site. The browser keeps both, so later visits start in under a second and work offline. **Remove it** deletes the download. The guide text never leaves the device.

How the natural voice runs (`src/speech/`):

- The model runs in a Web Worker (`kokoro.worker.ts`), so the page stays smooth. Its code (about 2 MB) is only loaded once someone opts in, and the main bundle doesn't include it.
- It runs on the CPU (WebAssembly), on several cores. Multi-threading needs the page to be cross-origin isolated (the `Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy` headers). The dev and preview servers send them (`vite.config.ts`). GitHub Pages can't, so the built site installs a small service worker (`public/coi-sw.js`, registered by `src/isolation.ts`) that adds them; it takes effect from the second page load, or straight away (one reload) for someone who already uses the natural voice. Third-party files must allow cross-origin use under these headers; the Google Fonts stylesheet has `crossorigin` for that.
- Speed on a recent Mac: multi-threaded, it makes speech in about 0.6× the time it takes to play, so playback is continuous after a short start (about a second for the first sentence). Single-threaded it's about 1.25×, which means pauses. WebGPU with the same model was slower in testing.
- Up to three copies of the model run side by side (`poolSize` in `natural.ts`: three on 12+ cores, two on 6+, one on phones), each making one piece at a time. Jobs are handed out by urgency: what's playing now, then the next three parts, then background warm-up. The first copy downloads the model; the others start from the cache once it's ready.
- Once the voice is ready, it quietly makes the opening of every section (`warm`), so pressing Play anywhere starts at once.
- Short sentences are joined into pieces of up to 160 characters (`speechChunks`), because each call to the model has a fixed cost. A long first sentence starts with its opening phrase ("Nervous system:"), which plays while the rest is made.
- In development, each piece logs how long it took to make against how long it plays (`[voice] … ms to make … ms of audio`), and the dev server prints those lines in its terminal.
- Generated audio is kept in memory by speaker, speed and text (the most recent 150 pieces), so pausing and resuming or going back replays instantly.

Voice settings live in their own `localStorage` key, `nimbus.readaloud`, apart from study progress. Bad or unknown values fall back to the defaults.

## Saved progress in the browser version

People's progress lives in their browser's `localStorage`, so every release must read what every earlier release wrote. The rules, which are enforced in `src/local/store.ts` and tested in `src/local/store.test.ts` against a fixture saved exactly as the first public release saves data:

1. **`version` stays `1` forever.** The first release wiped any state whose version wasn't 1, and a tab opened before a deploy keeps running old code. Changing `version` would let an old tab erase new data.
2. **Schema changes bump `schema`** and add a step to `MIGRATIONS`. Steps only add or fill in fields. They never rename or remove anything, so older open tabs still understand the data.
3. **Unknown fields are kept.** A newer release may have added them.
4. **Unreadable data is backed up** to a `nimbus.local.backup.<time>` key before anything else happens, and so is everything before "Reset to starting data".
5. **The snapshot only seeds new browsers.** It's never merged into or swapped for anyone's existing progress, so pushing a new snapshot only changes what brand-new visitors start with.

## How a study set is made

1. **Read the files** (`backend/study/parsing.py`). PDF via pypdf (with page markers), PPTX via python-pptx (slide text and speaker notes), DOCX via python-docx (paragraphs and tables), text and Markdown as is, and VTT/SRT captions with timestamps, cue numbers, tags and repeated auto-caption lines removed. Audio goes through `litellm.transcription`. Each source gets a type (slides, notes, transcript or reading) based on its file type and name. Uploaded files are never stored, only their text.
2. **Sort the material** (`prompts.EXTRACT_SYSTEM`). The model puts every substantive piece into *kept* (a self-contained study point, a verbatim excerpt, the source and a topic) or *left out* (an excerpt, a category and a one-sentence reason). The rules that matter most:
   - Slide and handout content counts as examinable unless the instructor says otherwise.
   - "This won't be on the exam", "fun fact", "just for curiosity" and similar exclude only the thing being discussed at that moment, and a later reversal brings it back.
   - A spoken exclusion in a transcript overrides the same content on a slide.
   - Tangents, anecdotes, logistics (office hours, deadlines, grading) and filler are left out.
   - Repeats are kept once, and the repeat is marked as a duplicate.
   - Nothing outside the material is ever added.

   Large uploads are split into roughly 60k-character batches (`generation.chunk_sources`).
3. **Write questions** (`prompts.QUESTION_SYSTEM`) from the numbered kept points only. Multiple choice has exactly four options with plausible wrong answers. Fill-in-the-blank has exactly one `____` and a list of accepted alternatives. Every question has an explanation and the IDs of the points it tests. `generation.clean_question` drops anything malformed and shuffles the choices, because models tend to put the right answer first.
4. **Save** everything in one short transaction, after both model calls have finished.

The study set page shows the result as marked-up notes: kept points are highlighted, and left-out material is struck through in red with the reason in the margin.

Replies are parsed as JSON from plain text (`llm.parse_json_reply` tolerates code fences and extra prose). Provider JSON modes aren't used, because some providers implement them with forced tool calls that newer models reject.

## The cats

The roster is `cat.BREEDS` in `backend/study/cat.py`. Unlocks depend on total right answers.

| Pet | Look | Unlocks at | Gets hungry per hour |
| --- | --- | --- | --- |
| Nimbus | Silver tabby | Start | 2% |
| Mochi | Round fluffy white loaf (imported pixel for pixel from a reference sprite) | Start | 1.5% |
| Biscuit | Orange tabby, paw raised, long ringed tail | Start | 3.5% |
| Pebble | Grey and white, big striped plume tail | Start | 2% |
| Toast | Tabby and white, usually lying down | Start | 1.5% |
| Pepper | Tuxedo | 10 | 2% |
| Nori | Calico | 20 | 2.5% |
| Latte | Siamese | 35 | 1.5% |
| Smoky | Blue grey | 50 | 2% |
| Kinako | Shiba pup, green collar, curled tail | 65 | 3% |
| Sky | Husky pup, blue eyes, grey cap and patch | 80 | 2.5% |
| Bean | Floppy-eared puppy with a brown patch | 95 | 3% |
| Waffle | Corgi in a yellow bandana | 110 | 3.5% |
| Dumpling | Round white puffball pup | 125 | 1.5% |
| Maple | Red panda hood | 150 | 2.5% |
| Yuzu | Soaking in a hot spring | 200 | 1% |
| Chomp | Shark costume | 250 | 3% |

The five starters and the five pups are drawn from a reference sheet of pixel pets. Each one matches its reference in silhouette, markings, colors, pose and accessory, but is drawn fresh by the generator rather than traced, since the sheet is another artist's work.

- Right answers feed whichever cat you chose. Pick one with **Feed [name]** on the home page, or with the small cat buttons beside the questions.
- A right answer earns 1 kibble, which adds 6% to how full she is. Every 5th right answer in a row earns a bonus kibble.
- A wrong answer resets the streak and makes her sad. Nothing is taken away.
- Because each cat gets hungry at her own rate, the cats need feeding at different times. A cat under 25% is marked hungry. At 90% or more she's full.
- **A full cat doesn't eat.** A right answer while she's full earns a **pet** instead of kibble, so cats are never overfed. Pets wait beside her until you choose one: head pat, chin scratch, ear scritch, belly rub or brush. Each pet adds 10% happiness, and she reacts with hearts and a line that depends on what you chose. Happiness wears off at 1% an hour, slower than hunger, and is shown as five hearts under her fullness. Earned pets can go to any unlocked cat.
- When an answer crosses an unlock threshold, a dialog introduces the new cat and offers to start feeding her.
- Click a cat's name to rename her.

Answers are graded on the server (`grading.py`). Fill-in-the-blank answers ignore case, punctuation and a leading "the/a/an", accept the listed alternatives, and forgive a small typo in answers of six or more letters. Numbers must match exactly.

In a study round, each question is asked once and a missed question comes back once at the end (`frontend/src/lib/studyQueue.ts`). The score counts first tries only. Number keys 1 to 4 pick a multiple choice answer.

### How the pixel cats are drawn

The style follows hand-drawn pixel sprite sheets: flat color, a 1-pixel outline in a darker tone of each cat's coat, dot eyes, pink blush, and a slightly darker shade on the body.

- **Body plans** ("kinds") are generated by `frontend/scripts/cat_poses.py` into `src/cats/poses.ts`. There are nine:
  - Cats: regular, tabby with a long ringed tail, fluffy plume tail, and the round puff.
  - Dogs: shiba, husky, corgi, floppy-eared puppy, and the round puffball.

  Each kind combines a head shape (cat, small-eared puff, pointy dog ears, floppy ears, round), a tail (thin, long, plume, flag, curl, stub, wag) and an optional accessory (collar with a tag, or a bandana).
- **Poses:** each kind comes in five: sit, sit with the tail swished, waving a paw, loaf, and curled up. A breed can choose a different resting pose: Toast settles lying down, and Biscuit settles with her paw raised. Each pose is built from layers (tail, body, head, raised paw). Every layer gets its own outline, and later layers draw over earlier ones, which gives clean lines between the head and body. Run `make sprites` to regenerate the poses after editing the script, or `make sprites-preview` to also write a preview PNG.
- **Colors** (`src/cats/sprites.ts`): each breed colors the zones of a pose (coat, shade, stripes, white areas, outline, eye color).
- **Faces:** open, blink, happy (^ ^ with an open mouth), sad (with tears), hungry (mouth open) and sleep.
- **Costumes** are drawn relative to the head, so they fit every pose: the shark hood with fin and teeth, the red panda hood, and a towel. Yuzu also gets a hot-spring pool with rocks and a leafy sprig, and she stays sitting in the water.
- **Animation** (`src/cats/animation.ts`): every 2 to 6 seconds a cat plays an idle action: blink, tail swish, wave, smile, hop, jump, spin, loaf, curl up, or sleep with floating "z"s. Which actions she picks depends on her mood: a hungry cat paces and hops, and a full one mostly naps. A right answer makes her jump and then wave. A wrong answer makes her droop with tears. Hops, jumps and spins move in whole steps, like a sprite sheet, and all motion is turned off under `prefers-reduced-motion`.
- **Rendering:** `components/Pixels.tsx` draws the grid as a crisp SVG and merges runs of one color into a single rect.

**Importing an exact sprite.** `frontend/scripts/import_sprite.py` turns a pixel-art PNG, or a scaled-up screenshot of one, into an exact sprite:

```sh
cd frontend
uv run --with pillow python scripts/import_sprite.py path/to/sprite.png scripts/sprites/name.txt
```

1. It finds the pixel grid from where dark and light pixels meet. Screenshots are often scaled by a fraction, for example 5.28 screen pixels per sprite pixel.
2. It reads each cell's average color.
3. It flood-fills the outside, then labels the zones: outline, fill, inner ears, blush, eyes and mouth.
4. It prints the result. Check the eye and mouth labels, since those are guesses.

To use an imported sprite, add a kind with `imported="sprites/name.txt"` in `cat_poses.py`, then pick that kind and its colors for a breed in `sprites.ts`.

An imported sprite looks exactly like its source in every pose. It still blinks, smiles, sleeps, hops, jumps and spins, because only the face and whole-body motion change. Mochi was made this way.

Only import art you have the rights to use, especially before deploying the app publicly.

To add a cat:

1. Add a `Breed` in `backend/study/cat.py`.
2. Add a matching entry in `BREEDS` in `sprites.ts`.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Status, configured model, and whether an access code is required. Always open. |
| `GET /api/cats` | All cats (locked and unlocked), how full each one is, her mood, and overall progress, including which cat is being fed. |
| `PATCH /api/cats/:key` `{name}` | Rename an unlocked cat. |
| `POST /api/cats/:key/feed-next` | Choose which cat right answers feed. |
| `POST /api/cats/:key/pet` `{kind}` | Spend an earned pet (`head_pat`, `chin_scratch`, `ear_scritch`, `belly_rub`, `brush`). Returns the cat, now happier, and `progress`. 400 when no pets are left. |
| `GET /api/decks` | List study sets with counts. |
| `POST /api/decks/prompt` (multipart) | Same fields as `POST /api/decks`. Returns `prompt`, `chars` and the parsed `sources`, for pasting into ChatGPT. No model call is made. |
| `POST /api/decks/import` (JSON) | `title`, `include_mc`, `include_fill`, `sources` (from `/decks/prompt`) and `reply` (ChatGPT's answer). Returns the study set, or a 400 that says how to fix the reply. |
| `POST /api/decks` (multipart) | `title`, `files[]`, `pasted_text`, `pasted_kind`, `include_mc`, `include_fill`, `count` (5 to 60). Runs both model calls and returns the full study set. Returns 400 for bad input and 502 when the model call fails. Nothing is saved on failure. |
| `GET /api/decks/:id`, `DELETE /api/decks/:id` | A study set with sources, kept and left-out points, and questions. |
| `GET /api/decks/:id/guide/prompt` | The prompt to paste into ChatGPT to write the study guide. |
| `PUT /api/decks/:id/guide` `{guide}` | Save a pasted study guide (the ```markdown block is extracted). |
| `POST /api/decks/:id/guide` | Write the study guide with the app's model (needs a key). |
| `GET /api/decks/:id/questions/prompt?count=10` | The prompt to paste into ChatGPT for more questions (1 to 30). |
| `PUT /api/decks/:id/questions` `{reply}` | Add the questions in ChatGPT's reply, skipping repeats. Returns `added` and the study set. |
| `POST /api/decks/:id/questions` `{count}` | Write more questions with the app's model (needs a key). |
| `POST /api/questions/:id/answer` `{answer}` | Grades the answer, feeds the chosen cat, and returns `correct`, `answer`, `explanation`, `kibble_earned`, `pets_earned` (instead of kibble when she's full), `cat`, `progress` and `unlocked` (any cats this answer unlocked). |

When `ACCESS_CODE` is set, every call except `/health` needs an `X-Access-Code` header.

## Tests

```sh
make test        # everything
make test-api    # pytest: parsing, grading, cat rules, prompt and JSON handling, API with a fake model
make test-web    # TypeScript check and Vitest
make test-e2e    # Playwright, desktop Chrome and a Pixel 7
cd frontend && npm run build:pages && npx playwright test -c e2e-pages/playwright.config.ts   # the Pages build, no server
```

The Playwright suite mocks `/api` in the browser (`frontend/e2e/mockApi.ts`), so it needs no backend and no LLM key. The backend API tests replace `llm.complete_json` with a fake. Nothing in the test suite calls a real model.

You asked for Jest. Vitest is used instead because it runs on Vite's own config, and its API (`describe`, `it`, `expect`, `vi.fn`) matches Jest's.

## Deploy to Render (free)

`render.yaml` is a Render Blueprint that creates three things:

- `nimbus-api`: a free Python web service running gunicorn. Migrations run on start, because free instances can't use a pre-deploy command.
- `nimbus-web`: a free static site, with every path rewritten to `index.html`.
- `nimbus-db`: a free Postgres database.

Steps:

1. Push this repo to GitHub.
2. In the Render dashboard, choose **New**, then **Blueprint**, and pick the repo.
3. When Render asks for the `sync: false` values, fill them in:
   - `nimbus-api`: `LLM_API_KEY`, `ACCESS_CODE` (pick any phrase), `CORS_ALLOWED_ORIGINS` (the static site's URL, e.g. `https://nimbus-web.onrender.com`), and `TRANSCRIPTION_API_KEY` if you want audio uploads.
   - `nimbus-web`: `VITE_API_URL`, the API's URL, e.g. `https://nimbus-api.onrender.com`.
4. Vite bakes `VITE_API_URL` in at build time. If you change it, redeploy the static site.

Free-tier limits to know about:

- Free web services sleep after about 15 minutes without traffic. The first request after that takes up to about a minute.
- Render's free Postgres databases expire after a limited time (30 days when this was written). Check Render's current free-tier docs. For a database that doesn't expire, create a free [Neon](https://neon.tech) Postgres database and paste its connection string into `DATABASE_URL` instead of using `nimbus-db`.
- Generating a study set usually takes one to three minutes. Gunicorn's timeout is 300 seconds.

## Project layout

```
backend/
  nimbus/            Django settings and URLs
  study/
    models.py        Deck, Source, ExtractedPoint (kept or left out), Question, Progress, Cat
    parsing.py       file to text
    prompts.py       the sorting and question prompts
    llm.py           LiteLLM calls and JSON parsing (the only module that talks to a provider)
    generation.py    chunking, validation, building a study set
    grading.py       answer checking
    cat.py           the cat roster, unlock thresholds, hunger rates, feeding rules
    views.py, urls.py, middleware.py (access code)
    tests/
frontend/
  src/
    cats/sprites.ts          breed colors, faces, costumes, food bowl
    cats/poses.ts            generated by scripts/cat_poses.py
    cats/animation.ts        idle actions and answer reactions
    components/Pixels.tsx    renders a grid as crisp pixels
    components/PixelCat.tsx animated cat, bowl, fullness meter
    components/CatPanel.tsx  the cat being fed: speech bubble, bowl, renaming
    components/CatPicker.tsx every cat (choose who to feed, see what's locked) and the study-mode switcher
    components/UnlockDialog.tsx
    components/StudyGuide.tsx, GuideReader.tsx, Markdown.tsx   the guide, its player, and the Markdown renderer
    speech/                  read-aloud: browser voice, Kokoro worker and client, playback hook, settings
    pages/                   Home, NewDeck, DeckPage (kept and left out), Study
    lib/studyQueue.ts        round logic
    styles.css               design tokens and all styles
  e2e/                       Playwright specs and the mock API
render.yaml, Makefile
```

## Design notes

- **Concept:** little pixel cats, in the style of hand-drawn pixel sprite sheets. The page is plain warm white. Panels, buttons and cards are chunky "stickers" with a brown outline (`#4A2C20`) and a solid drop shadow, echoing the cats' 1-pixel outlines.
- **Palette:** warm white `#FBF8F3`, outline brown `#4A2C20`, water blue `#3F8FBF` for every primary action, orange `#F0A23B` and kibble `#A85F2A` for food and fullness, green and red for right and wrong answers.
- **Type:** DotGothic16, a dot-matrix face, for headings, names, numbers and buttons. M PLUS Rounded 1c for everything people read.
- **Motion:** the cats' idle actions and answer reactions, plus a kibble dropping into the bowl. Nothing else on the page moves on its own.
- **The red panda cat:** one reference was a trademarked character in a red panda costume. Maple is an original cat in a red panda hood, not a copy of that character.
- **Review page:** kept points are highlighted, left-out items are struck through, and each item has a green or red tag naming its reason.
