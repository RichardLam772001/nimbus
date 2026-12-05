/**
 * The same API as ../api.ts, answered from localStorage instead of the server.
 * Used when the app is built with VITE_DATA=local (the GitHub Pages version).
 */
import shared from "./shared.json";
import { readFile, guessKind } from "./files";
import { readReply, ReplyError } from "./reply";
import * as rules from "./rules";
import { load, nextId, save, type State, type StoredDeck } from "./store";
import { cleanQuestion, parseJsonReply } from "./reply";
import type { AnswerResult, Cat, CatsResponse, ChatGptPrompt, Deck, DeckSummary, ImportBody, Interaction, MoreQuestionsResult, Mood, PetResult, Point, PromptSource, SourceKind } from "../types";

class LocalError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const SOURCE_KINDS = new Set(["notes", "slides", "transcript", "reading"]);
const MAX_TOTAL_CHARS = 600_000;
const CATEGORIES = new Set(["not_on_exam", "tangent", "logistics", "duplicate", "filler"]);

function catPayload(state: State, breed: rules.BreedInfo, mood?: Mood): Cat {
  const stored = state.cats[breed.key];
  const base = { key: breed.key, description: breed.description, unlock_at: breed.unlock_at, fancy: breed.fancy };
  if (!stored) return { ...base, unlocked: false, name: breed.name, fullness: null, mood: "locked", kibble_eaten: 0, happiness: null, pets: 0 };
  const now = Date.now();
  const fullness = rules.decayed(stored.fullness, stored.updated_at, now, breed.hunger_per_hour);
  return {
    ...base,
    unlocked: true,
    name: stored.name,
    fullness: Math.round(fullness * 10) / 10,
    mood: mood ?? rules.restingMood(fullness),
    kibble_eaten: stored.kibble_eaten,
    happiness: Math.round(rules.happinessNow(stored.happiness, stored.happy_at, now) * 10) / 10,
    pets: stored.pets,
  };
}

/** Write how hungry and how happy she is right now, so either can change from here. Port of views.settle. */
function settle(cat: State["cats"][string], breed: rules.BreedInfo, now: number) {
  cat.fullness = rules.decayed(cat.fullness, cat.updated_at, now, breed.hunger_per_hour);
  cat.happiness = rules.happinessNow(cat.happiness, cat.happy_at, now);
  cat.updated_at = cat.happy_at = now;
}

/** Give every unlocked breed a stored cat. */
function syncCats(state: State) {
  for (const breed of rules.BREEDS) {
    if (!state.cats[breed.key] && state.progress.total_correct >= breed.unlock_at) {
      state.cats[breed.key] = {
        name: breed.name,
        fullness: rules.RULES.starting_fullness,
        kibble_eaten: 0,
        happiness: rules.RULES.starting_happiness,
        happy_at: Date.now(),
        pets: 0,
        updated_at: Date.now(),
      };
    }
  }
  if (!state.cats[state.progress.active_cat]) state.progress.active_cat = "nimbus";
}

function catsPayload(state: State): CatsResponse {
  syncCats(state);
  return { progress: { ...state.progress }, cats: rules.BREEDS.map((b) => catPayload(state, b)) };
}

function summary(deck: StoredDeck): DeckSummary {
  const { id, title, created_at, include_mc, include_fill } = deck;
  return {
    id, title, created_at, include_mc, include_fill,
    question_count: deck.questions.length,
    kept_count: deck.points.filter((p) => p.kept).length,
    left_out_count: deck.points.filter((p) => !p.kept).length,
  };
}

function detail(deck: StoredDeck): Deck {
  return {
    ...summary(deck),
    guide: deck.guide ?? "",
    sources: deck.sources.map(({ id, name, kind, chars }) => ({ id, name, kind, chars })),
    points: deck.points,
    questions: deck.questions.map(({ accepted: _accepted, ...q }) => q),
  };
}

function findDeck(state: State, id: number): StoredDeck {
  const deck = state.decks.find((d) => d.id === id);
  if (!deck) throw new LocalError("That study set doesn't exist.", 404);
  return deck;
}

function readOptions(form: { get(name: string): unknown }) {
  const truthy = (v: unknown) => ["1", "true", "on", "yes"].includes(String(v ?? "true").toLowerCase());
  const includeMc = truthy(form.get("include_mc"));
  const includeFill = truthy(form.get("include_fill"));
  if (!includeMc && !includeFill) throw new LocalError("Turn on at least one question type.", 400);
  const count = Number.parseInt(String(form.get("count") ?? "20"), 10);
  return {
    title: String(form.get("title") ?? "").trim().slice(0, 200),
    includeMc,
    includeFill,
    count: Math.max(5, Math.min(60, Number.isNaN(count) ? 20 : count)),
    kinds: [includeMc && "mc", includeFill && "fill"].filter(Boolean) as string[],
  };
}

async function readSources(form: FormData): Promise<PromptSource[]> {
  const sources: PromptSource[] = [];
  for (const entry of form.getAll("files")) {
    if (!(entry instanceof File)) continue;
    let text: string;
    try {
      text = await readFile(entry);
    } catch (err) {
      throw new LocalError(err instanceof Error ? err.message : String(err), 400);
    }
    if (text.trim()) sources.push({ name: entry.name, kind: guessKind(entry.name), text });
  }
  const pasted = String(form.get("pasted_text") ?? "").trim();
  if (pasted) {
    const kind = String(form.get("pasted_kind") ?? "notes");
    sources.push({ name: "Pasted text", kind: (SOURCE_KINDS.has(kind) ? kind : "notes") as SourceKind, text: pasted });
  }
  if (!sources.length) throw new LocalError("Add a file or paste some text first.", 400);
  if (sources.reduce((n, s) => n + s.text.length, 0) > MAX_TOTAL_CHARS) {
    throw new LocalError("That's more than about 150 pages of text. Split it into smaller study sets.", 400);
  }
  return sources;
}

function sourceBlocks(sources: PromptSource[]): string {
  const p = shared.prompt;
  return sources
    .map((s) =>
      p.source_block
        .replace(p.name_token, () => s.name)
        .replace(p.kind_token, () => s.kind)
        .replace(p.text_token, () => s.text.trim()),
    )
    .join("\n\n");
}

/** Rebuild prompts.chatgpt_prompt from the templates the server exported. */
export function chatgptPrompt(sources: PromptSource[], count: number, kinds: string[]): string {
  const p = shared.prompt;
  const template = p.templates[kinds.join(",") as keyof typeof p.templates];
  return template.replace(p.count_token, String(count)).replace(p.material_token, () => sourceBlocks(sources));
}

/** Rebuild prompts.chatgpt_guide_prompt from the template the server exported. */
export function guidePrompt(sources: PromptSource[]): string {
  const g = shared.guide_prompt;
  return g.template.replace(g.material_token, () => sourceBlocks(sources));
}

const GUIDE_FENCE = /```(?:markdown|md)?\s*\n([\s\S]*?)\n?```/i;
const MAX_GUIDE_CHARS = 200_000;

/** Port of generation.clean_guide: keep the fenced block from a pasted ChatGPT reply. */
export function cleanGuide(raw: string): string {
  let text = (raw ?? "").trim();
  const match = GUIDE_FENCE.exec(text);
  if (match) text = match[1].trim();
  if (!text) throw new LocalError("Paste the study guide first.", 400);
  if (text.length > MAX_GUIDE_CHARS) {
    throw new LocalError("That study guide is too long to save. Split the material into smaller study sets.", 400);
  }
  return text;
}

// ---- More questions (ports of generation.read_more_reply, add_questions and prompts.chatgpt_more_prompt) ----

const keptPoints = (deck: StoredDeck) => deck.points.filter((p) => p.kept);
const deckKinds = (deck: StoredDeck) => [deck.include_mc && "mc", deck.include_fill && "fill"].filter(Boolean) as string[];
const sameQuestion = (prompt: string) => prompt.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Rebuild prompts.chatgpt_more_prompt from the templates the server exported. */
export function morePrompt(points: Point[], existing: string[], count: number, kinds: string[]): string {
  const m = shared.more_prompt;
  const template = m.templates[kinds.join(",") as keyof typeof m.templates];
  const pointLines = points
    .map((p, i) =>
      m.point_line
        .replace(m.id_token, String(i + 1))
        .replace(m.topic_token, () => p.topic || "General")
        .replace(m.text_token, () => p.point),
    )
    .join("\n");
  const existingLines = existing.length
    ? existing.map((q) => m.existing_line.replace(m.question_token, () => q)).join("\n")
    : m.no_questions;
  return template
    .replace(m.count_token, String(Math.max(1, Math.min(m.max_count, count))))
    .replace(m.points_token, () => pointLines)
    .replace(m.existing_token, () => existingLines);
}

export function readMoreReply(raw: string, kinds: string[], pointCount: number) {
  if (!raw.trim()) throw new LocalError("Paste ChatGPT's reply first.", 400);
  let reply: Record<string, unknown>;
  try {
    reply = parseJsonReply(raw);
  } catch {
    throw new LocalError("Couldn't find the questions in that reply. Paste ChatGPT's whole answer, including the ```json block.", 400);
  }
  const valid = new Set(Array.from({ length: pointCount }, (_, i) => i + 1));
  const questions = (Array.isArray(reply.questions) ? reply.questions : [])
    .filter((q): q is Record<string, unknown> => !!q && typeof q === "object")
    .map((q) => cleanQuestion(q, kinds, valid))
    .filter((q) => q !== null);
  if (!questions.length) {
    throw new LocalError(
      "That reply has no usable questions. Multiple choice needs exactly 4 choices with the answer among them, " +
        "and fill in the blank needs one ____ in the sentence.",
      400,
    );
  }
  return questions;
}

const later = <T>(fn: () => T): Promise<T> =>
  new Promise((resolve, reject) => {
    try {
      resolve(fn());
    } catch (err) {
      reject(err);
    }
  });

export const localApi = {
  health: () => later(() => ({ ok: true, model: "ChatGPT (copy and paste)", llm_configured: false, access_code_required: false })),

  cats: () =>
    later(() => {
      const state = load();
      const result = catsPayload(state);
      save(state);
      return result;
    }),

  renameCat: (key: string, name: string) =>
    later(() => {
      const state = load();
      syncCats(state);
      if (!state.cats[key]) throw new LocalError("That cat isn't unlocked yet.", 404);
      if (!name.trim()) throw new LocalError("Give her a name.", 400);
      state.cats[key].name = name.trim().slice(0, 40);
      save(state);
      return catsPayload(state);
    }),

  feedNext: (key: string) =>
    later(() => {
      const state = load();
      syncCats(state);
      if (!state.cats[key]) throw new LocalError("That cat isn't unlocked yet.", 400);
      state.progress.active_cat = key;
      save(state);
      return catsPayload(state);
    }),

  petCat: (key: string, kind: Interaction) =>
    later((): PetResult => {
      if (!rules.RULES.interactions.includes(kind)) throw new LocalError("She doesn't know that one.", 400);
      const state = load();
      syncCats(state);
      const cat = state.cats[key];
      if (!cat) throw new LocalError("That cat isn't unlocked yet.", 400);
      if (state.progress.pets_banked < 1) throw new LocalError("Answer a question right to earn another pet.", 400);
      const breed = rules.BREEDS.find((b) => b.key === key)!;
      settle(cat, breed, Date.now());
      cat.happiness = rules.pet(cat.happiness);
      cat.pets += 1;
      state.progress.pets_banked -= 1;
      save(state);
      return { kind, cat: catPayload(state, breed, "happy"), progress: { ...state.progress } };
    }),

  decks: () => later(() => load().decks.map(summary).sort((a, b) => b.created_at.localeCompare(a.created_at))),

  deck: (id: number) => later(() => detail(findDeck(load(), id))),

  createDeck: (_form: FormData): Promise<Deck> =>
    Promise.reject(new LocalError("This version has no AI key. Use “With ChatGPT” instead.", 400)),

  deckPrompt: async (form: FormData): Promise<ChatGptPrompt> => {
    const options = readOptions(form);
    const sources = await readSources(form);
    const prompt = chatgptPrompt(sources, options.count, options.kinds);
    return { prompt, chars: prompt.length, sources };
  },

  importDeck: (body: ImportBody) =>
    later(() => {
      const options = readOptions({ get: (k: string) => (body as unknown as Record<string, unknown>)[k] });
      if (!options.title) throw new LocalError("Give the study set a name.", 400);
      const sources = (body.sources ?? []).filter((s) => String(s.text ?? "").trim());
      if (!sources.length) throw new LocalError("The material is missing. Go back and add it again.", 400);

      let parsed;
      try {
        parsed = readReply(body.reply ?? "", options.kinds);
      } catch (err) {
        if (err instanceof ReplyError) throw new LocalError(err.message, 400);
        throw err;
      }

      const state = load();
      const deckId = nextId(state.decks);
      const allPoints = state.decks.flatMap((d) => d.points);
      const allQuestions = state.decks.flatMap((d) => d.questions);
      let pointId = nextId(allPoints);
      let questionId = nextId(allQuestions);
      const str = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

      const kept: Point[] = parsed.kept.map((p) => ({
        id: pointId++, kept: true, point: str(p.point), excerpt: str(p.excerpt), source: str(p.source),
        topic: str(p.topic).slice(0, 120), reason: "", category: "",
      }));
      const leftOut: Point[] = parsed.leftOut.map((p) => {
        const category = str(p.category);
        return {
          id: pointId++, kept: false, point: "", excerpt: str(p.excerpt), source: str(p.source), topic: "",
          reason: str(p.reason), category: (CATEGORIES.has(category) ? category : "filler") as Point["category"],
        };
      });
      const deck: StoredDeck = {
        id: deckId,
        title: options.title,
        guide: "",
        created_at: new Date().toISOString(),
        include_mc: options.includeMc,
        include_fill: options.includeFill,
        question_count: 0, kept_count: 0, left_out_count: 0,
        sources: sources.map((s, i) => ({ id: i + 1, name: s.name, kind: s.kind, chars: s.text.length, text: s.text })),
        points: [...kept, ...leftOut],
        questions: parsed.questions.map((q) => ({
          id: questionId++, kind: q.kind, prompt: q.prompt, choices: q.choices, answer: q.answer, accepted: q.accepted,
          explanation: q.explanation, topic: q.point_ids.length ? kept[q.point_ids[0] - 1].topic : "",
          times_seen: 0, times_correct: 0,
        })),
      };
      state.decks.push(deck);
      save(state);
      return detail(deck);
    }),

  guidePrompt: (id: number) =>
    later(() => {
      const deck = findDeck(load(), id);
      if (!deck.sources.length) throw new LocalError("This study set has no material to make a guide from.", 400);
      const prompt = guidePrompt(deck.sources);
      return { prompt, chars: prompt.length };
    }),

  saveGuide: (id: number, guide: string) =>
    later(() => {
      const state = load();
      const deck = findDeck(state, id);
      deck.guide = cleanGuide(guide);
      save(state);
      return detail(deck);
    }),

  generateGuide: (_id: number): Promise<Deck> =>
    Promise.reject(new LocalError("This version has no AI key. Use ChatGPT instead.", 400)),

  moreQuestionsPrompt: (id: number, count: number) =>
    later(() => {
      const deck = findDeck(load(), id);
      const points = keptPoints(deck);
      if (!points.length) throw new LocalError("This study set has no kept points to write questions from.", 400);
      const prompt = morePrompt(points, deck.questions.map((q) => q.prompt), count, deckKinds(deck));
      return { prompt, chars: prompt.length };
    }),

  importMoreQuestions: (id: number, reply: string) =>
    later((): MoreQuestionsResult => {
      const state = load();
      const deck = findDeck(state, id);
      const points = keptPoints(deck);
      if (!points.length) throw new LocalError("This study set has no kept points to write questions from.", 400);
      const questions = readMoreReply(reply, deckKinds(deck), points.length);
      let questionId = nextId(state.decks.flatMap((d) => d.questions));
      const seen = new Set(deck.questions.map((q) => sameQuestion(q.prompt)));
      let added = 0;
      for (const q of questions) {
        const same = sameQuestion(q.prompt);
        if (seen.has(same)) continue;
        seen.add(same);
        deck.questions.push({
          id: questionId++, kind: q.kind, prompt: q.prompt, choices: q.choices, answer: q.answer, accepted: q.accepted,
          explanation: q.explanation, topic: q.point_ids.length ? points[q.point_ids[0] - 1].topic : "",
          times_seen: 0, times_correct: 0,
        });
        added++;
      }
      save(state);
      return { added, deck: detail(deck) };
    }),

  generateMoreQuestions: (_id: number, _count: number): Promise<MoreQuestionsResult> =>
    Promise.reject(new LocalError("This version has no AI key. Use ChatGPT instead.", 400)),

  deleteDeck: (id: number) =>
    later(() => {
      const state = load();
      findDeck(state, id);
      state.decks = state.decks.filter((d) => d.id !== id);
      save(state);
    }),

  answer: (questionId: number, given: string) =>
    later((): AnswerResult => {
      const state = load();
      const question = state.decks.flatMap((d) => d.questions).find((q) => q.id === questionId);
      if (!question) throw new LocalError("That question doesn't exist.", 404);
      const correct =
        question.kind === "mc"
          ? rules.mcIsCorrect(given, question.answer)
          : rules.fillIsCorrect(given, question.answer, question.accepted ?? []);
      question.times_seen += 1;
      question.times_correct += Number(correct);

      const progress = state.progress;
      const before = progress.total_correct;
      const result = rules.answerResult(progress.streak, progress.best_streak, correct);
      progress.streak = result.streak;
      progress.best_streak = result.bestStreak;
      progress.kibble_total += result.kibble;
      progress.total_correct += Number(correct);
      progress.total_wrong += Number(!correct);

      syncCats(state);
      const key = state.cats[progress.active_cat] ? progress.active_cat : "nimbus";
      const breed = rules.BREEDS.find((b) => b.key === key)!;
      const cat = state.cats[key];
      settle(cat, breed, Date.now());
      // A full cat can't eat any more: what she'd have eaten becomes pets instead.
      const petsEarned = correct && rules.isFull(cat.fullness) ? result.kibble : 0;
      const kibble = petsEarned ? 0 : result.kibble;
      cat.fullness = rules.feed(cat.fullness, kibble);
      cat.kibble_eaten += kibble;
      progress.kibble_total -= result.kibble - kibble;
      progress.pets_banked += petsEarned;
      save(state);

      return {
        correct,
        answer: question.answer,
        explanation: question.explanation,
        kibble_earned: kibble,
        pets_earned: petsEarned,
        cat: catPayload(state, breed, result.mood),
        progress: { ...progress },
        unlocked: rules.newlyUnlocked(before, progress.total_correct).map((b) => catPayload(state, b)),
      };
    }),
};
