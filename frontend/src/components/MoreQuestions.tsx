import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { ChatGptSteps } from "./ChatGptSteps";
import type { Deck } from "../types";

const COUNTS = [5, 10, 15, 20];

interface Props {
  deck: Deck;
  onAdded: (deck: Deck, added: number) => void;
  onClose: () => void;
}

/**
 * Adds questions to a study set: copy a prompt into ChatGPT, paste the reply
 * back. The prompt lists the set's points and the questions it already has, so
 * ChatGPT writes new ones; any repeats are skipped when they're added.
 */
export function MoreQuestions({ deck, onAdded, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [count, setCount] = useState(10);
  const [prompt, setPrompt] = useState<{ prompt: string; chars: number } | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal?.();
    api
      .health()
      .then((h) => setHasKey(h.llm_configured))
      .catch(() => setHasKey(false));
  }, []);

  useEffect(() => {
    let live = true;
    setPrompt(null);
    api
      .moreQuestionsPrompt(deck.id, count)
      .then((p) => live && setPrompt(p))
      .catch((e) => live && setError(e.message));
    return () => {
      live = false;
    };
  }, [deck.id, count]);

  async function run(action: () => Promise<{ added: number; deck: Deck }>) {
    setError("");
    setBusy(true);
    try {
      const result = await action();
      if (result.added === 0) {
        setError("Those are all questions this set already has. Ask ChatGPT for different ones and paste again.");
        return;
      }
      onAdded(result.deck, result.added);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={ref} className="more-questions" aria-labelledby="more-title" onCancel={onClose}>
      <div className="more-questions__head">
        <h2 id="more-title">More questions for “{deck.title}”</h2>
        <button type="button" className="link-button" onClick={onClose}>
          Close
        </button>
      </div>
      <p>
        New questions from the same {deck.kept_count} study points. ChatGPT sees the {deck.question_count} questions
        you already have, so it writes different ones.
      </p>
      <label className="more-questions__count">
        <span>How many</span>
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {COUNTS.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {hasKey && (
        <p>
          <button type="button" className="button primary" disabled={busy} onClick={() => run(() => api.generateMoreQuestions(deck.id, count))}>
            {busy ? "Writing questions…" : "Write them in the app"}
          </button>{" "}
          Or use ChatGPT, no key needed:
        </p>
      )}
      {prompt ? (
        <ChatGptSteps
          contents={`Your study points, the questions you already have, and the rules for writing ${count} new ones.`}
          prompt={prompt}
          replyHint="Paste its whole answer, including the ```json block. Questions you already have are skipped."
          submitLabel="Add these questions"
          busyLabel="Adding questions…"
          busy={busy}
          error={error}
          onSubmit={(reply) => run(() => api.importMoreQuestions(deck.id, reply))}
        />
      ) : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : (
        <p aria-busy="true">Getting the prompt ready…</p>
      )}
    </dialog>
  );
}
