import { describe, expect, it } from "vitest";
import { guessKind } from "./NewDeck";

describe("guessKind", () => {
  it.each([
    ["lecture 4.vtt", "transcript"],
    ["recording.m4a", "transcript"],
    ["Week 3.pptx", "slides"],
    ["chapter2.pdf", "reading"],
    ["notes.md", "notes"],
  ])("%s is %s", (name, kind) => {
    expect(guessKind(name)).toBe(kind);
  });
});
