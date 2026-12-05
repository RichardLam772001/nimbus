import type { AnswerResult, CatsResponse, ChatGptPrompt, Deck, DeckSummary, ImportBody } from "./types";

const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");
const CODE_KEY = "nimbus.accessCode";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export const accessCode = {
  get: () => localStorage.getItem(CODE_KEY) ?? "",
  set: (code: string) => localStorage.setItem(CODE_KEY, code),
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const code = accessCode.get();
  if (code) headers.set("X-Access-Code", code);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");

  let res: Response;
  try {
    res = await fetch(`${BASE}/api${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Can't reach the server. Check that the backend is running.", 0);
  }
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(body.detail ?? `Request failed (${res.status}).`, res.status);
  return body as T;
}

const httpApi = {
  health: () =>
    request<{ ok: boolean; model: string; llm_configured: boolean; access_code_required: boolean }>("/health"),
  cats: () => request<CatsResponse>("/cats"),
  renameCat: (key: string, name: string) =>
    request<CatsResponse>(`/cats/${key}`, { method: "PATCH", body: JSON.stringify({ name }) }),
  feedNext: (key: string) => request<CatsResponse>(`/cats/${key}/feed-next`, { method: "POST" }),
  decks: () => request<DeckSummary[]>("/decks"),
  deck: (id: number) => request<Deck>(`/decks/${id}`),
  createDeck: (form: FormData) => request<Deck>("/decks", { method: "POST", body: form }),
  /** Build the prompt to paste into ChatGPT. Same form fields as createDeck. */
  deckPrompt: (form: FormData) => request<ChatGptPrompt>("/decks/prompt", { method: "POST", body: form }),
  /** Make a study set from ChatGPT's reply. */
  importDeck: (body: ImportBody) => request<Deck>("/decks/import", { method: "POST", body: JSON.stringify(body) }),
  deleteDeck: (id: number) => request<void>(`/decks/${id}`, { method: "DELETE" }),
  /** The prompt to paste into ChatGPT to write a study set's study guide. */
  guidePrompt: (id: number) => request<{ prompt: string; chars: number }>(`/decks/${id}/guide/prompt`),
  /** Save a study guide pasted from ChatGPT. */
  saveGuide: (id: number, guide: string) =>
    request<Deck>(`/decks/${id}/guide`, { method: "PUT", body: JSON.stringify({ guide }) }),
  /** Write the study guide with the app's own model (needs an API key). */
  generateGuide: (id: number) => request<Deck>(`/decks/${id}/guide`, { method: "POST" }),
  answer: (questionId: number, answer: string) =>
    request<AnswerResult>(`/questions/${questionId}/answer`, {
      method: "POST",
      body: JSON.stringify({ answer }),
    }),
};

/**
 * Built with VITE_DATA=local (the GitHub Pages version), the app keeps its data
 * in localStorage and makes study sets through ChatGPT; no server needed.
 */
export const isLocal = import.meta.env.VITE_DATA === "local";
export const api: typeof httpApi = isLocal ? (await import("./local/localApi")).localApi : httpApi;
