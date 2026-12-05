import { useEffect, useRef, useState } from "react";
import { Bowl, FullnessBeads, HappinessHearts, PixelCat } from "./PixelCat";
import { catLine, INTERACTIONS, reactionLine, wantsPetLine } from "../lib/catLines";
import { useCats } from "../lib/catContext";
import type { Interaction, Mood } from "../types";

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
  const { active, rename, progress, pet } = useCats();
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  // The last pet she got, shown for a few seconds: her reaction and a burst of hearts.
  const [petted, setPetted] = useState<{ kind: Interaction; n: number } | null>(null);
  const [petError, setPetError] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  if (!active) return <section className={`cat-panel cat-panel--${size}`} aria-busy="true" />;

  const shown: Mood = petted ? "happy" : (mood ?? active.mood);
  const fullness = active.fullness ?? 0;
  const pets = progress?.pets_banked ?? 0;

  async function give(kind: Interaction) {
    setPetError("");
    try {
      const result = await pet(kind);
      setPetted({ kind, n: result.cat.pets });
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setPetted(null), 3500);
    } catch (e) {
      setPetError(e instanceof Error ? e.message : String(e));
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (draft.trim() && active) await rename(active.key, draft.trim());
    setRenaming(false);
  }

  return (
    <section className={`cat-panel cat-panel--${size}`} aria-label={`${active.name}, the cat you're feeding`}>
      <p className="speech" aria-live="polite">
        {petted
          ? reactionLine(petted.kind, petted.n - 1)
          : pets > 0
            ? wantsPetLine(turn)
            : catLine(shown, turn)}
      </p>
      <div className="cat-stage">
        <PixelCat catKey={active.key} mood={shown} name={active.name} />
        {petted && (
          <span key={petted.n} className="pet-hearts" aria-hidden="true">
            <span className="heart is-full" />
            <span className="heart is-full" />
            <span className="heart is-full" />
          </span>
        )}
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
        {active.happiness !== null && (
          <div className="fullness-row">
            <HappinessHearts happiness={active.happiness} />
            <span className="fullness__label">{Math.round(active.happiness)}% happy</span>
          </div>
        )}
        {pets > 0 && (
          <div className="pet-actions" role="group" aria-label={`Ways to pet ${active.name}`}>
            <p className="pet-actions__label">
              {pets === 1 ? "You earned a pet." : `You earned ${pets} pets.`} {active.name} would love:
            </p>
            <div className="pet-actions__buttons">
              {INTERACTIONS.map(({ kind, label }) => (
                <button key={kind} type="button" className="button small" onClick={() => give(kind)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {petError && (
          <p className="error" role="alert">
            {petError}
          </p>
        )}
      </div>
    </section>
  );
}
