import { describe, expect, it } from "vitest";
import { advance, current, isDone, record, shuffle, startRound, summary } from "./studyQueue";

const noShuffle = () => 0.999; // keeps the order stable

describe("study round", () => {
  it("asks every question once when all are right", () => {
    let round = startRound([1, 2, 3], noShuffle);
    const asked: number[] = [];
    while (!isDone(round)) {
      const id = current(round)!;
      asked.push(id);
      round = advance(record(round, id, true));
    }
    expect(asked.sort()).toEqual([1, 2, 3]);
    expect(summary(round)).toEqual({ asked: 3, right: 3, missed: [] });
  });

  it("brings a missed question back once at the end", () => {
    let round = startRound([1, 2], noShuffle);
    const first = current(round)!;
    round = advance(record(round, first, false));
    round = advance(record(round, current(round)!, true));
    expect(isDone(round)).toBe(false);
    expect(current(round)).toBe(first);

    // Missing it again doesn't queue it a third time.
    round = advance(record(round, first, false));
    expect(isDone(round)).toBe(true);
  });

  it("scores the first try only", () => {
    let round = startRound([7], noShuffle);
    round = advance(record(round, 7, false));
    round = advance(record(round, 7, true));
    expect(summary(round)).toEqual({ asked: 1, right: 0, missed: [7] });
  });
});

describe("shuffle", () => {
  it("keeps every item and doesn't mutate the input", () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});
