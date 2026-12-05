import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ACTIONS, restingFrame, useCatFrames } from "./animation";
import { posesFor } from "./sprites";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("useCatFrames", () => {
  it("jumps with a happy face right after a right answer, then settles", () => {
    const { result } = renderHook(() => useCatFrames("happy", { idle: false }));
    expect(result.current).toMatchObject({ face: "happy", motion: "jump" });
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current).toMatchObject(restingFrame("happy"));
  });

  it("droops with tears when sad", () => {
    const { result } = renderHook(() => useCatFrames("sad"));
    expect(result.current).toMatchObject({ pose: "sit", face: "sad", motion: "droop" });
  });

  it("plays idle actions over time", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99); // picks the last option: curl up
    const { result } = renderHook(() => useCatFrames("content"));
    expect(result.current.pose).toBe("sit");
    act(() => vi.advanceTimersByTime(6100));
    expect(result.current).toMatchObject({ pose: "curl", face: "blink" });
    act(() => vi.advanceTimersByTime(ACTIONS.curl[0].ms));
    expect(result.current.pose).toBe("sit");
  });

  it("naps when full", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { result } = renderHook(() => useCatFrames("full"));
    act(() => vi.advanceTimersByTime(2300));
    expect(result.current).toMatchObject({ pose: "curl", face: "sleep" });
  });

  it("never leaves the water for the hot spring cat", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { result } = renderHook(() => useCatFrames("full", { allowed: posesFor("yuzu") }));
    for (let i = 0; i < 6; i++) {
      act(() => vi.advanceTimersByTime(3000));
      expect(posesFor("yuzu")).toContain(result.current.pose);
    }
  });

  it("stays still for locked cats", () => {
    const { result } = renderHook(() => useCatFrames("locked"));
    act(() => vi.advanceTimersByTime(20000));
    expect(result.current.pose).toBe("sit");
  });
});
