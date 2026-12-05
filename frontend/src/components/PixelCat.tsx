import { Pixels } from "./Pixels";
import { bowlGrid, catGrid, KIBBLE, posesFor, restPoseFor } from "../cats/sprites";
import { useCatFrames } from "../cats/animation";
import { moodLabel } from "../lib/catLines";
import type { Mood } from "../types";

interface Props {
  catKey: string;
  mood: Mood;
  name: string;
  /** Play idle animations (blinking, hopping, naps...). */
  idle?: boolean;
  className?: string;
}

export function PixelCat({ catKey, mood, name, idle = true, className = "" }: Props) {
  const frame = useCatFrames(mood, { idle, allowed: posesFor(catKey), rest: restPoseFor(catKey) });
  const locked = mood === "locked";
  return (
    <div className={`pixel-cat pixel-cat--${mood} ${frame.motion ? `is-${frame.motion}` : ""} ${className}`} data-pose={frame.pose}>
      <Pixels
        grid={catGrid(catKey, frame.pose, frame.face, locked)}
        className="pixel-cat__sprite"
        label={locked ? `${name}, locked` : `${name} is ${moodLabel(mood)}`}
      />
      {frame.face === "sleep" && (
        <span className="pixel-cat__z" aria-hidden="true">
          z<span>z</span>
        </span>
      )}
    </div>
  );
}

export function Bowl({ kibble, feedKey = 0 }: { kibble: number; feedKey?: number }) {
  return (
    <div className="bowl">
      <Pixels grid={bowlGrid(kibble)} className="bowl__pixels" />
      {feedKey > 0 && <span key={feedKey} className="bowl__drop" style={{ background: KIBBLE }} aria-hidden="true" />}
    </div>
  );
}

/** Ten pixel blocks that fill with kibble colour as she gets full. */
export function FullnessBeads({ fullness }: { fullness: number }) {
  const filled = Math.round(fullness / 10);
  return (
    <span className="fullness" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(fullness)} aria-label="How full she is">
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < filled ? "fullness__bead is-full" : "fullness__bead"} />
      ))}
    </span>
  );
}

/** Five pixel hearts that fill as she gets happier. */
export function HappinessHearts({ happiness }: { happiness: number }) {
  const filled = Math.round(happiness / 20);
  return (
    <span className="hearts" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(happiness)} aria-label="How happy she is">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className={i < filled ? "heart is-full" : "heart"} />
      ))}
    </span>
  );
}
