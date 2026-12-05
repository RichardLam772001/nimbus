import { useState } from "react";
import { Bowl, FullnessBeads, PixelCat } from "./PixelCat";
import { catLine } from "../lib/catLines";
import { useCats } from "../lib/catContext";
import type { Mood } from "../types";

interface Props {
  /** Overrides the cat's resting mood, e.g. "reading" while generating. */
  mood?: Mood;
  /** Kibble drawn in the bowl; defaults to a pile sized by how full she is. */
  bowl?: number;
  feedKey?: number;
  turn?: number;
  size?: "large" | "small";
}

/** The cat your right answers are feeding, with her bowl and speech bubble. */
export function CatPanel({ mood, bowl, feedKey, turn = 0, size = "large" }: Props) {
  const { active, rename } = useCats();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  if (!active) return <section className={`cat-panel cat-panel--${size}`} aria-busy="true" />;

  const shown: Mood = mood ?? active.mood;
  const fullness = active.fullness ?? 0;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (draft.trim() && active) await rename(active.key, draft.trim());
    setRenaming(false);
  }

  return (
    <section className={`cat-panel cat-panel--${size}`} aria-label={`${active.name}, the cat you're feeding`}>
      <p className="speech" aria-live="polite">
        {catLine(shown, turn)}
      </p>
      <div className="cat-stage">
        <PixelCat catKey={active.key} mood={shown} name={active.name} />
        <Bowl kibble={bowl ?? Math.round((fullness / 100) * 12)} feedKey={feedKey} />
      </div>
      <div className="cat-meta">
        {renaming ? (
          <form onSubmit={save} className="rename">
            <label htmlFor="cat-name" className="visually-hidden">
              Cat's name
            </label>
            <input id="cat-name" autoFocus maxLength={40} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={() => setRenaming(false)} />
          </form>
        ) : (
          <button
            type="button"
            className="cat-name"
            title="Rename"
            onClick={() => {
              setDraft(active.name);
              setRenaming(true);
            }}
          >
            {active.name}
          </button>
        )}
        <p className="cat-desc">{active.description}</p>
        <div className="fullness-row">
          <FullnessBeads fullness={fullness} />
          <span className="fullness__label">{Math.round(fullness)}% full</span>
        </div>
      </div>
    </section>
  );
}
