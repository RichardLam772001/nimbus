/**
 * The browser-only build keeps everything in localStorage. On first visit it
 * starts from snapshot.json, exported from the server database with
 * `python manage.py export_snapshot`.
 *
 * Real people's progress lives here, so every release must be able to read what
 * every earlier release wrote. The rules:
 *
 * 1. `version` stays 1 forever. Release 1 wiped any state whose version wasn't 1,
 *    and a tab opened before a deploy keeps running old code, so changing it
 *    would let an old tab erase data written by new code.
 * 2. Schema changes bump `schema` and add a step to MIGRATIONS. Steps only add
 *    or fill in fields; they never rename or delete them, so older tabs still
 *    understand the data.
 * 3. Fields we don't know about are kept, never stripped. A newer release may
 *    have added them.
 * 4. Data that can't be read is copied to a backup key before anything else
 *    happens, so it can be recovered.
 * 5. The snapshot only seeds a browser with no saved data. It never replaces
 *    or merges into someone's existing progress.
 */
import type { Deck, Point, Progress, Question } from "../types";

export const STORAGE_KEY = "nimbus.local.v1";
export const BACKUP_PREFIX = "nimbus.local.backup.";

/** The current schema. Bump it and add a step to MIGRATIONS when the stored shape changes. */
export const SCHEMA = 3;

export interface StoredQuestion extends Question {
  accepted: string[];
}

export interface StoredDeck extends Omit<Deck, "questions" | "sources"> {
  questions: StoredQuestion[];
  sources: { id: number; name: string; kind: Deck["sources"][number]["kind"]; chars: number; text: string }[];
  points: Point[];
}

export interface StoredCat {
  name: string;
  fullness: number;
  kibble_eaten: number;
  happiness: number;
  /** When happiness was last written; it wears off from here. */
  happy_at: number;
  pets: number;
  updated_at: number;
}

export interface State {
  version: 1;
  schema: number;
  progress: Progress;
  cats: Record<string, StoredCat>;
  decks: StoredDeck[];
}

interface Snapshot {
  progress: Progress;
  cats: Record<string, Omit<StoredCat, "updated_at" | "happiness" | "happy_at" | "pets"> & Partial<StoredCat>>;
  decks: StoredDeck[];
}

// snapshot.json is optional: without it the browser version starts empty.
const found = import.meta.glob<Snapshot>("./snapshot.json", { eager: true, import: "default" });
const snapshot: Snapshot = found["./snapshot.json"] ?? {
  progress: { kibble_total: 0, streak: 0, best_streak: 0, total_correct: 0, total_wrong: 0, active_cat: "nimbus", pets_banked: 0 },
  cats: {},
  decks: [],
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;

/**
 * Upgrade steps. MIGRATIONS[n] turns schema n-1 into schema n.
 * Schema 1 is what the first release wrote (no `schema` field at all).
 */
const MIGRATIONS: Record<number, (state: Loose) => void> = {
  // 2: study guides. Each study set gets an empty guide.
  2: (state) => {
    for (const deck of state.decks ?? []) deck.guide ??= "";
  },
  // 3: pets. Cats get happiness and a pet count; progress keeps the pets earned while a cat was full.
  3: (state) => {
    for (const cat of Object.values<Loose>(state.cats ?? {})) {
      if (cat && typeof cat === "object") {
        cat.happiness ??= 50;
        cat.happy_at ??= Date.now();
        cat.pets ??= 0;
      }
    }
    if (state.progress && typeof state.progress === "object") state.progress.pets_banked ??= 0;
  },
};

const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);
const list = (v: unknown) => (Array.isArray(v) ? v : []);

/**
 * Fill in anything missing or malformed with safe defaults, in place.
 * Unknown fields are left alone.
 */
export function normalize(state: Loose, now = Date.now()): State {
  state.version = 1;
  const p = (state.progress ??= {});
  p.kibble_total = num(p.kibble_total);
  p.streak = num(p.streak);
  p.best_streak = num(p.best_streak);
  p.total_correct = num(p.total_correct);
  p.total_wrong = num(p.total_wrong);
  p.active_cat = str(p.active_cat, "nimbus");
  p.pets_banked = num(p.pets_banked);

  if (!state.cats || typeof state.cats !== "object" || Array.isArray(state.cats)) state.cats = {};
  for (const [key, cat] of Object.entries<Loose>(state.cats)) {
    if (!cat || typeof cat !== "object") {
      delete state.cats[key];
      continue;
    }
    cat.name = str(cat.name, key.charAt(0).toUpperCase() + key.slice(1));
    cat.fullness = num(cat.fullness, 50);
    cat.kibble_eaten = num(cat.kibble_eaten);
    cat.happiness = num(cat.happiness, 50);
    cat.happy_at = num(cat.happy_at, now);
    cat.pets = num(cat.pets);
    cat.updated_at = num(cat.updated_at, now);
  }

  state.decks = list(state.decks).filter((d: Loose) => d && typeof d === "object" && typeof d.id === "number");
  for (const deck of state.decks) {
    deck.title = str(deck.title, "Untitled");
    deck.created_at = str(deck.created_at, new Date(now).toISOString());
    deck.include_mc = deck.include_mc !== false;
    deck.include_fill = deck.include_fill !== false;
    deck.sources = list(deck.sources);
    deck.points = list(deck.points);
    deck.questions = list(deck.questions).filter((q: Loose) => q && typeof q.id === "number");
    deck.guide = str(deck.guide);
    for (const q of deck.questions) {
      q.choices = list(q.choices);
      q.accepted = list(q.accepted);
      q.times_seen = num(q.times_seen);
      q.times_correct = num(q.times_correct);
      q.explanation = str(q.explanation);
      q.topic = str(q.topic);
    }
  }
  return state as State;
}

function fromSnapshot(now = Date.now()): State {
  const cats: Record<string, StoredCat> = {};
  for (const [key, c] of Object.entries(snapshot.cats)) cats[key] = { happiness: 50, pets: 0, ...c, updated_at: now, happy_at: now };
  const state: Loose = {
    version: 1,
    schema: 1,
    progress: { ...snapshot.progress },
    cats,
    decks: structuredClone(snapshot.decks),
  };
  migrate(state);
  return normalize(state, now);
}

/** Run every upgrade step the state hasn't had yet. Returns true if anything ran. */
export function migrate(state: Loose): boolean {
  const from = num(state.schema, 1);
  if (from >= SCHEMA) return false; // current, or written by a newer release: leave it be
  for (let n = from + 1; n <= SCHEMA; n++) MIGRATIONS[n]?.(state);
  state.schema = SCHEMA;
  return true;
}

function backup(raw: string, why: string) {
  try {
    localStorage.setItem(`${BACKUP_PREFIX}${Date.now()}`, JSON.stringify({ why, raw }));
  } catch {
    // Storage is full; nothing more we can do without risking the original.
  }
}

export function load(): State {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    // Storage unavailable (some private modes): run from the snapshot in memory.
    return fromSnapshot();
  }

  if (raw) {
    let parsed: Loose;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = undefined;
    }
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const before = JSON.stringify(parsed);
      migrate(parsed);
      const state = normalize(parsed);
      if (JSON.stringify(state) !== before) save(state);
      return state;
    }
    // Unreadable: keep a copy before starting fresh, so nothing is lost for good.
    backup(raw, "unreadable");
  }

  const state = fromSnapshot();
  save(state);
  return state;
}

export function save(state: State) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private mode or full storage: keep working in memory for this visit.
  }
}

/** Go back to the snapshot. The current data is backed up first, just in case. */
export function reset() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) backup(raw, "reset");
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing to reset.
  }
}

export function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}
