/** Turn a reply pasted from ChatGPT into a study set. Port of generation.read_reply. */

export class ReplyError extends Error {}

export interface RawPoint {
  id?: unknown;
  point?: unknown;
  excerpt?: unknown;
  source?: unknown;
  topic?: unknown;
  category?: unknown;
  reason?: unknown;
}

export interface CleanQuestion {
  kind: "mc" | "fill";
  prompt: string;
  answer: string;
  explanation: string;
  point_ids: number[];
  choices: string[];
  accepted: string[];
}

const text = (v: unknown) => (v === null || v === undefined ? "" : String(v).trim());

export function parseJsonReply(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
  const attempt = (s: string) => {
    const value = JSON.parse(s);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    return value as Record<string, unknown>;
  };
  try {
    return attempt(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end <= start) throw new Error("no JSON");
    return attempt(cleaned.slice(start, end + 1));
  }
}

function shuffle<T>(items: T[], random = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function cleanQuestion(raw: Record<string, unknown>, kinds: string[], validIds: Set<number>, random = Math.random): CleanQuestion | null {
  const kind = text(raw.type);
  const prompt = text(raw.prompt);
  const answer = text(raw.answer);
  if (!kinds.includes(kind) || !prompt || !answer) return null;
  const ids = (Array.isArray(raw.point_ids) ? raw.point_ids : []).filter(
    (i): i is number => Number.isInteger(i) && validIds.has(i as number),
  );
  const q: CleanQuestion = { kind: kind as "mc" | "fill", prompt, answer, explanation: text(raw.explanation), point_ids: ids, choices: [], accepted: [] };
  if (kind === "mc") {
    const choices = (Array.isArray(raw.choices) ? raw.choices : []).map(text).filter(Boolean);
    if (choices.length !== 4 || new Set(choices).size !== 4 || !choices.includes(answer)) return null;
    q.choices = shuffle(choices, random); // models tend to put the answer first
  } else {
    if (prompt.split("____").length !== 2) return null;
    q.accepted = (Array.isArray(raw.accepted) ? raw.accepted : []).map(text).filter(Boolean);
  }
  return q;
}

export function readReply(raw: string, kinds: string[]) {
  if (!raw.trim()) throw new ReplyError("Paste ChatGPT's reply first.");
  let reply: Record<string, unknown>;
  try {
    reply = parseJsonReply(raw);
  } catch {
    throw new ReplyError(
      "Couldn't find the study set in that reply. Paste ChatGPT's whole answer, including the ```json block. " +
        'If it stopped partway, ask it to "continue the JSON" and paste everything.',
    );
  }
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []) as RawPoint[];
  const kept = list(reply.kept).filter((p) => text(p.point));
  const leftOut = list(reply.left_out).filter((p) => text(p.excerpt));
  if (!kept.length) throw new ReplyError("That reply has no kept points. Check you pasted the whole answer.");

  // Questions refer to kept points by "id" when ChatGPT gives one, otherwise by position.
  const ids = new Map<number, number>();
  kept.forEach((p, n) => ids.set(Number.isInteger(p.id) ? (p.id as number) : n + 1, n + 1));
  const questions = (Array.isArray(reply.questions) ? reply.questions : [])
    .filter((q): q is Record<string, unknown> => !!q && typeof q === "object")
    .map((q) => ({
      ...q,
      point_ids: (Array.isArray(q.point_ids) ? q.point_ids : []).filter((i) => ids.has(i)).map((i) => ids.get(i)!),
    }))
    .map((q) => cleanQuestion(q, kinds, new Set(ids.values())))
    .filter((q): q is CleanQuestion => q !== null);
  if (!questions.length) {
    throw new ReplyError(
      "That reply has no usable questions. Multiple choice needs exactly 4 choices with the answer among them, " +
        "and fill in the blank needs one ____ in the sentence.",
    );
  }
  return { kept, leftOut, questions };
}
