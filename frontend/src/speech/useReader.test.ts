import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { aborted, type Engine } from "./engine";
import { useReader } from "./useReader";

/** An engine that "speaks" until the test says a part is finished. */
function fakeEngine() {
  const spoken: string[] = [];
  const prepared: string[] = [];
  let finish: (() => void) | null = null;
  const engine: Engine = {
    speak(text, _options, signal) {
      spoken.push(text);
      return new Promise((resolve, reject) => {
        finish = resolve;
        signal.addEventListener("abort", () => reject(aborted()));
      });
    },
    prepare(text) {
      prepared.push(text);
    },
  };
  return { engine, spoken, prepared, finishPart: () => act(() => finish?.()) };
}

const PARTS = ["One.", "Two.", "Three."];
const OPTIONS = { rate: 1, voice: "" };

describe("useReader", () => {
  it("reads every part in order, getting the next one ready, then stops", async () => {
    const fake = fakeEngine();
    const { result } = renderHook(() => useReader(PARTS, fake.engine, OPTIONS));
    act(() => result.current.play());
    expect(result.current.status).toBe("playing");
    expect(result.current.index).toBe(0);
    expect(fake.prepared).toEqual(["Two.", "Three."]);
    await fake.finishPart();
    await waitFor(() => expect(result.current.index).toBe(1));
    await fake.finishPart();
    await waitFor(() => expect(result.current.index).toBe(2));
    await fake.finishPart();
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(result.current.index).toBe(-1);
    expect(fake.spoken).toEqual(PARTS);
  });

  it("pauses, then resumes from the start of the same part", async () => {
    const fake = fakeEngine();
    const { result } = renderHook(() => useReader(PARTS, fake.engine, OPTIONS));
    act(() => result.current.play());
    await fake.finishPart();
    await waitFor(() => expect(result.current.index).toBe(1));
    act(() => result.current.pause());
    expect(result.current.status).toBe("paused");
    act(() => result.current.play());
    expect(fake.spoken).toEqual(["One.", "Two.", "Two."]);
  });

  it("skips ahead and back while playing, and moves the place while paused", () => {
    const fake = fakeEngine();
    const { result } = renderHook(() => useReader(PARTS, fake.engine, OPTIONS));
    act(() => result.current.play());
    act(() => result.current.next());
    expect(fake.spoken).toEqual(["One.", "Two."]);
    act(() => result.current.back());
    expect(fake.spoken).toEqual(["One.", "Two.", "One."]);
    act(() => result.current.pause());
    act(() => result.current.next());
    act(() => result.current.next());
    act(() => result.current.next());
    expect(result.current.index).toBe(2);
    expect(fake.spoken).toHaveLength(3);
  });

  it("restarts the current part when the speed changes", () => {
    const fake = fakeEngine();
    const { result, rerender } = renderHook(({ rate }) => useReader(PARTS, fake.engine, { rate, voice: "" }), {
      initialProps: { rate: 1 },
    });
    act(() => result.current.play());
    rerender({ rate: 1.5 });
    expect(fake.spoken).toEqual(["One.", "One."]);
    expect(result.current.status).toBe("playing");
  });

  it("shows engine errors and stops", async () => {
    const engine: Engine = { speak: () => Promise.reject(new Error("No voice")) };
    const { result } = renderHook(() => useReader(PARTS, engine, OPTIONS));
    act(() => result.current.play());
    await waitFor(() => expect(result.current.error).toBe("No voice"));
    expect(result.current.status).toBe("paused");
  });

  it("stops talking when the page goes away", () => {
    const fake = fakeEngine();
    let stopped = false;
    const engine: Engine = {
      speak: (text, options, signal) => {
        signal.addEventListener("abort", () => (stopped = true));
        return fake.engine.speak(text, options, signal);
      },
    };
    const { result, unmount } = renderHook(() => useReader(PARTS, engine, OPTIONS));
    act(() => result.current.play());
    unmount();
    expect(stopped).toBe(true);
  });

  it("plays one section on its own and stops at its end", async () => {
    const fake = fakeEngine();
    const parts = ["Intro.", "Section A.", "A point.", "Section B."];
    const { result } = renderHook(() => useReader(parts, fake.engine, OPTIONS));
    act(() => result.current.playRange(1, 2));
    expect(result.current.index).toBe(1);
    expect(result.current.end).toBe(2);
    // Nothing past the section is prepared.
    expect(fake.prepared).toEqual(["A point."]);
    await fake.finishPart();
    await waitFor(() => expect(result.current.index).toBe(2));
    await fake.finishPart();
    await waitFor(() => expect(result.current.status).toBe("idle"));
    expect(result.current.end).toBeNull();
    expect(fake.spoken).toEqual(["Section A.", "A point."]);
  });
});
