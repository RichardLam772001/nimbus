import { useCallback, useEffect, useRef, useState } from "react";
import { isAbort, type Engine, type SpeakOptions } from "./engine";

export type ReaderStatus = "idle" | "playing" | "paused";

/**
 * Reads a list of parts aloud, one after another, with play, pause, skip and stop.
 * Pausing stops mid-part; playing again restarts that part, which is more
 * reliable across browsers than pausing speech in place.
 */
export function useReader(parts: string[], engine: Engine, options: SpeakOptions) {
  const [status, setStatus] = useState<ReaderStatus>("idle");
  const [index, setIndex] = useState(-1);
  const [error, setError] = useState("");
  const run = useRef<AbortController | null>(null);
  const latest = useRef({ parts, engine, options, index });
  latest.current = { parts, engine, options, index };

  const halt = () => {
    run.current?.abort();
    run.current = null;
  };

  const start = useCallback(async (from: number) => {
    halt();
    const controller = new AbortController();
    run.current = controller;
    setError("");
    setStatus("playing");
    const { parts, engine, options } = latest.current;
    for (let i = Math.max(0, from); i < parts.length; i++) {
      setIndex(i);
      const speaking = engine.speak(parts[i], options, controller.signal);
      if (parts[i + 1]) engine.prepare?.(parts[i + 1], options);
      try {
        await speaking;
      } catch (e) {
        if (isAbort(e) || controller.signal.aborted) return;
        setError(e instanceof Error ? e.message : String(e));
        setStatus("paused");
        run.current = null;
        return;
      }
      if (controller.signal.aborted) return;
    }
    run.current = null;
    setStatus("idle");
    setIndex(-1);
  }, []);

  const play = useCallback(() => void start(latest.current.index < 0 ? 0 : latest.current.index), [start]);

  const pause = useCallback(() => {
    halt();
    setStatus("paused");
  }, []);

  const stop = useCallback(() => {
    halt();
    setStatus("idle");
    setIndex(-1);
  }, []);

  const jump = useCallback(
    (to: number) => {
      const last = latest.current.parts.length - 1;
      const target = Math.min(Math.max(to, 0), last);
      if (run.current) void start(target);
      else {
        setIndex(target);
        setStatus("paused");
      }
    },
    [start],
  );

  const next = useCallback(() => jump(latest.current.index + 1), [jump]);
  const back = useCallback(() => jump(latest.current.index - 1), [jump]);

  // A new voice, speed or engine takes effect straight away, from the start of the current part.
  const optionsKey = `${options.voice}|${options.rate}`;
  useEffect(() => {
    if (run.current) void start(latest.current.index);
  }, [optionsKey, engine, start]);

  // The guide changed (a new one was saved): start over.
  const partsKey = parts.join("\n");
  useEffect(() => stop, [partsKey, stop]);

  return { status, index, error, play, pause, stop, next, back, jump };
}
