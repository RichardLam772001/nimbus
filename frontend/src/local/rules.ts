/** Ports of backend/study/cat.py and grading.py for the browser-only build. */
import shared from "./shared.json";

export const BREEDS = shared.breeds;
export const RULES = shared.cat_rules;
export type BreedInfo = (typeof BREEDS)[number];

export function decayed(fullness: number, since: number, now: number, hungerPerHour: number): number {
  const hours = Math.max((now - since) / 3_600_000, 0);
  return Math.max(fullness - hours * hungerPerHour, 0);
}

export const isFull = (fullness: number) => fullness >= RULES.full_at;

export function restingMood(fullness: number): "hungry" | "full" | "content" {
  if (fullness < 25) return "hungry";
  if (isFull(fullness)) return "full";
  return "content";
}

export function answerResult(streak: number, bestStreak: number, correct: boolean) {
  if (!correct) return { kibble: 0, streak: 0, bestStreak, mood: "sad" as const };
  const next = streak + 1;
  const kibble = 1 + (next % RULES.streak_bonus_every === 0 ? 1 : 0);
  return { kibble, streak: next, bestStreak: Math.max(bestStreak, next), mood: "happy" as const };
}

export function feed(fullness: number, kibble: number): number {
  return Math.min(fullness + kibble * RULES.fullness_per_kibble, RULES.max_fullness);
}

export function happinessNow(happiness: number, since: number, now: number): number {
  return decayed(happiness, since, now, RULES.happiness_lost_per_hour);
}

export function pet(happiness: number): number {
  return Math.min(happiness + RULES.happiness_per_pet, RULES.max_happiness);
}

export function newlyUnlocked(before: number, after: number): BreedInfo[] {
  return BREEDS.filter((b) => before < b.unlock_at && b.unlock_at <= after);
}

// ---- Grading ----

export function normalize(text: string): string {
  let t = text.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  t = t.toLowerCase().replace(/[^\w\s.%-]/g, "").trim().replace(/\.+$/, "");
  t = t.replace(/^(the|a|an)\s+/, "");
  return t.replace(/\s+/g, " ");
}

/** difflib.SequenceMatcher(None, a, b).ratio() for short strings. */
export function similarity(a: string, b: string): number {
  if (!a.length && !b.length) return 1;
  const matched = (alo: number, ahi: number, blo: number, bhi: number): number => {
    let bestI = alo, bestJ = blo, bestK = 0;
    for (let i = alo; i < ahi; i++) {
      for (let j = blo; j < bhi; j++) {
        let k = 0;
        while (i + k < ahi && j + k < bhi && a[i + k] === b[j + k]) k++;
        if (k > bestK) [bestI, bestJ, bestK] = [i, j, k];
      }
    }
    if (!bestK) return 0;
    return bestK + matched(alo, bestI, blo, bestJ) + matched(bestI + bestK, ahi, bestJ + bestK, bhi);
  };
  return (2 * matched(0, a.length, 0, b.length)) / (a.length + b.length);
}

export function fillIsCorrect(given: string, answer: string, accepted: string[]): boolean {
  const guess = normalize(given);
  if (!guess) return false;
  for (const candidate of [answer, ...accepted]) {
    const target = normalize(candidate);
    if (guess === target) return true;
    if (target.length >= 6 && !/\d/.test(target) && similarity(guess, target) >= 0.88) return true;
  }
  return false;
}

export function mcIsCorrect(given: string, answer: string): boolean {
  return given.trim() === answer.trim();
}
