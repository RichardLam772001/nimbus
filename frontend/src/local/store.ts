/**
 * The browser-only build keeps everything in localStorage. On first visit it
 * starts from snapshot.json, exported from the server database with
 * `python manage.py export_snapshot`.
 */
import type { Deck, Point, Progress, Question } from "../types";

export const STORAGE_KEY = "nimbus.local.v1";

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
  updated_at: number;
}

export interface State {
  version: 1;
  progress: Progress;
  cats: Record<string, StoredCat>;
  decks: StoredDeck[];
}

interface Snapshot {
  progress: Progress;
  cats: Record<string, Omit<StoredCat, "updated_at">>;
  decks: StoredDeck[];
}

// snapshot.json is optional: without it the browser version starts empty.
const found = import.meta.glob<Snapshot>("./snapshot.json", { eager: true, import: "default" });
const snapshot: Snapshot = found["./snapshot.json"] ?? {
  progress: { kibble_total: 0, streak: 0, best_streak: 0, total_correct: 0, total_wrong: 0, active_cat: "nimbus" },
  cats: {},
  decks: [],
};

function fromSnapshot(now = Date.now()): State {
  const cats: Record<string, StoredCat> = {};
  for (const [key, c] of Object.entries(snapshot.cats)) cats[key] = { ...c, updated_at: now };
  return {
    version: 1,
    progress: { ...snapshot.progress },
    cats,
    decks: structuredClone(snapshot.decks),
  };
}

export function load(): State {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const state = JSON.parse(raw) as State;
      if (state.version === 1) return state;
    }
  } catch {
    // Corrupt or unavailable storage: start again from the snapshot.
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

/** Forget local changes and go back to the snapshot. */
export function reset() {
  localStorage.removeItem(STORAGE_KEY);
}

export function nextId(items: { id: number }[]): number {
  return items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
}
