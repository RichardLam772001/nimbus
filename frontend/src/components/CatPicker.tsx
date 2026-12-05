import { FullnessBeads, PixelCat } from "./PixelCat";
import { useCats } from "../lib/catContext";

/** Every cat: unlocked ones you can choose to feed, locked ones with what unlocks them. */
export function CatPicker() {
  const { cats, progress, feedNext } = useCats();
  if (!progress) return null;
  const unlocked = cats.filter((c) => c.unlocked).length;

  return (
    <section className="cat-picker" aria-labelledby="cats-title">
      <div className="section-head">
        <h2 id="cats-title">Your pets</h2>
        <p>
          {unlocked} of {cats.length} unlocked. Each one gets hungry at her own pace, so check who needs feeding.
        </p>
      </div>
      <ul className="cat-grid">
        {cats.map((cat) => {
          const active = cat.key === progress.active_cat;
          const left = cat.unlock_at - progress.total_correct;
          return (
            <li key={cat.key} className={`cat-card${active ? " is-active" : ""}${cat.unlocked ? "" : " is-locked"}${cat.fancy ? " is-fancy" : ""}`}>
              <PixelCat catKey={cat.key} mood={cat.mood} name={cat.name} />
              <p className="cat-card__name">{cat.unlocked ? cat.name : "???"}</p>
              {cat.unlocked ? (
                <>
                  <FullnessBeads fullness={cat.fullness ?? 0} />
                  {cat.mood === "hungry" && !active && <p className="cat-card__hint">Hungry</p>}
                  {active ? (
                    <p className="cat-card__status">Eating your right answers</p>
                  ) : (
                    <button type="button" className="button small" onClick={() => feedNext(cat.key)}>
                      Feed {cat.name}
                    </button>
                  )}
                </>
              ) : (
                <p className="cat-card__lock">
                  {left} more right {left === 1 ? "answer" : "answers"} to unlock
                  {cat.fancy && <span className="cat-card__teaser">{cat.description}</span>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A compact row of unlocked cats for switching mid-study. */
export function CatSwitcher() {
  const { cats, progress, feedNext } = useCats();
  const unlocked = cats.filter((c) => c.unlocked);
  if (!progress || unlocked.length < 2) return null;
  return (
    <div className="cat-switcher" role="radiogroup" aria-label="Which cat to feed">
      {unlocked.map((cat) => (
        <button
          key={cat.key}
          type="button"
          role="radio"
          aria-checked={cat.key === progress.active_cat}
          aria-label={`Feed ${cat.name}`}
          title={`${cat.name}, ${Math.round(cat.fullness ?? 0)}% full`}
          onClick={() => feedNext(cat.key)}
        >
          <PixelCat catKey={cat.key} mood={cat.mood} name={cat.name} />
        </button>
      ))}
    </div>
  );
}
