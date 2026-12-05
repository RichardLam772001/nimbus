import { useEffect, useState } from "react";
import { api } from "../api";
import { ChatGptSteps } from "./ChatGptSteps";
import { Markdown } from "./Markdown";
import type { Deck } from "../types";

interface Props {
  deck: Deck;
  onSaved: (deck: Deck) => void;
}

/**
 * A study set's study guide: the material with the filler cut out, organised
 * by topic. Written by pasting a prompt into ChatGPT, or by the app when it has a key.
 */
export function StudyGuide({ deck, onSaved }: Props) {
  const [making, setMaking] = useState(!deck.guide);
  const [prompt, setPrompt] = useState<{ prompt: string; chars: number } | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!making || prompt) return;
    api.guidePrompt(deck.id).then(setPrompt).catch((e) => setError(e.message));
    api
      .health()
      .then((h) => setHasKey(h.llm_configured))
      .catch(() => setHasKey(false));
  }, [making, prompt, deck.id]);

  async function run(action: () => Promise<Deck>) {
    setError("");
    setBusy(true);
    try {
      onSaved(await action());
      setMaking(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!making && deck.guide) {
    return (
      <div className="guide-wrap">
        <article className="sheet guide" aria-label="Study guide">
          <Markdown text={deck.guide} />
        </article>
        <div className="guide__actions">
          <button type="button" className="link-button" onClick={() => setMaking(true)}>
            Make a new study guide
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="guide-maker">
      <div className="sheet guide-intro">
        <h2>Make a study guide</h2>
        <p>
          Your material with the filler cut out: only what you need to learn it, organised by topic, ending with a
          quick review. Tangents, logistics and anything your professor said won't be on the exam are left out.
        </p>
        {hasKey && (
          <button type="button" className="button primary" disabled={busy} onClick={() => run(() => api.generateGuide(deck.id))}>
            {busy ? "Writing the study guide…" : "Write it in the app"}
          </button>
        )}
        {hasKey && <p className="guide-intro__or">Or use ChatGPT, no key needed:</p>}
        {deck.guide && (
          <button type="button" className="link-button" onClick={() => setMaking(false)}>
            Keep the current study guide
          </button>
        )}
      </div>
      {error && !prompt && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {prompt && (
        <ChatGptSteps
          prompt={prompt}
          contents={`It has the rules for what to keep and cut, the format, and this study set's ${deck.sources.length} ${deck.sources.length === 1 ? "source" : "sources"}.`}
          replyHint="Paste the whole answer. Extra chat around the ```markdown block is fine; only the guide is kept."
          submitLabel="Save study guide"
          busyLabel="Saving…"
          busy={busy}
          error={error}
          onSubmit={(reply) => run(() => api.saveGuide(deck.id, reply))}
        />
      )}
    </div>
  );
}
