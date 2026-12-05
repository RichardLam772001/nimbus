import { useEffect, useRef, useState } from "react";
import type { Mood } from "../types";
import type { Face, Pose } from "./sprites";

export interface Frame {
  pose: Pose;
  face: Face;
  /** A CSS class for whole-sprite motion: hop, jump, spin, droop. */
  motion?: string;
  ms: number;
}

const f = (pose: Pose, face: Face, ms: number, motion?: string): Frame => ({ pose, face, ms, motion });

/** Short idle actions. Each ends by returning to the resting frame. */
export const ACTIONS: Record<string, Frame[]> = {
  blink: [f("sit", "blink", 160)],
  swish: [f("swish", "open", 280), f("sit", "open", 280), f("swish", "open", 280), f("sit", "open", 280), f("swish", "open", 280)],
  wave: [f("wave", "happy", 1400)],
  smile: [f("sit", "happy", 1300)],
  hop: [f("sit", "open", 700, "hop")],
  jump: [f("sit", "happy", 900, "jump")],
  spin: [f("sit", "open", 900, "spin")],
  loaf: [f("loaf", "open", 2200), f("loaf", "blink", 180), f("loaf", "open", 1400)],
  curl: [f("curl", "blink", 3200)],
  sleep: [f("curl", "sleep", 5200)],
};

const IDLE: Record<Mood, string[]> = {
  content: ["blink", "blink", "swish", "smile", "wave", "hop", "spin", "loaf", "curl"],
  full: ["sleep", "sleep", "curl", "loaf", "blink"],
  hungry: ["hop", "swish", "blink", "swish", "hop"],
  happy: ["smile", "jump", "wave", "spin", "hop"],
  sad: ["blink"],
  reading: ["blink", "loaf"],
  locked: [],
};

export function restingFrame(mood: Mood, rest: Pose = "sit"): Frame {
  switch (mood) {
    case "happy":
      return f("sit", "happy", 0);
    case "sad":
      return f("sit", "sad", 0, "droop");
    case "hungry":
      return f("sit", "hungry", 0);
    case "full":
      return f("loaf", "blink", 0);
    case "reading":
      return f("loaf", "open", 0);
    default:
      return f(rest, "open", 0);
  }
}

/** The reaction played the moment a mood changes (a right or wrong answer). */
function reaction(mood: Mood): Frame[] {
  if (mood === "happy") return [f("sit", "happy", 900, "jump"), f("wave", "happy", 900)];
  if (mood === "hungry") return [f("sit", "hungry", 700, "hop")];
  return [];
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Plays idle actions every few seconds and a reaction when the mood changes.
 * `allowed` limits poses (the hot spring cat stays sitting in the water), and
 * `rest` is the pose she settles back into (Toast lies down, Biscuit waves).
 */
export function useCatFrames(
  mood: Mood,
  { idle = true, allowed, rest: restPose = "sit" }: { idle?: boolean; allowed?: Pose[]; rest?: Pose } = {},
): Frame {
  const rest = restingFrame(mood, restPose);
  const [frame, setFrame] = useState<Frame>(rest);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const ok = (fr: Frame) => !allowed || allowed.includes(fr.pose);
    const fit = (fr: Frame): Frame => (ok(fr) ? fr : { ...fr, pose: "sit" });
    const base = fit(restingFrame(mood, restPose));
    let cancelled = false;

    const play = (frames: Frame[], then: () => void) => {
      const step = (i: number) => {
        if (cancelled) return;
        if (i >= frames.length) {
          setFrame(base);
          then();
          return;
        }
        setFrame(fit(frames[i]));
        timer.current = window.setTimeout(() => step(i + 1), frames[i].ms);
      };
      step(0);
    };

    const loop = () => {
      if (cancelled || !idle || prefersReducedMotion()) return;
      const options = IDLE[mood].filter((name) => ACTIONS[name].every(ok));
      if (!options.length) return;
      timer.current = window.setTimeout(() => {
        const name = options[Math.floor(Math.random() * options.length)];
        play(ACTIONS[name], loop);
      }, 2200 + Math.random() * 3800);
    };

    if (prefersReducedMotion() || mood === "locked") {
      setFrame(base);
    } else {
      play(reaction(mood), loop);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mood, idle, restPose, allowed?.join(",")]);

  return mood === "locked" ? rest : frame;
}
