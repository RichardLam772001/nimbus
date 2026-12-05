import { describe, expect, it } from "vitest";
import { splitSentences } from "./sentences";

describe("splitSentences", () => {
  it("splits at sentence ends and keeps the punctuation", () => {
    expect(splitSentences("Neurons carry signals. Glia support them! Why? “Quoted.” Done")).toEqual([
      "Neurons carry signals.",
      "Glia support them!",
      "Why?",
      "“Quoted.”",
      "Done",
    ]);
  });

  it("breaks long sentences into pieces no longer than the limit, at clause breaks where it can", () => {
    const long = "The sympathetic division prepares the body for action, raising heart rate and blood pressure, while the parasympathetic division calms it down, slowing the heart and helping digestion.";
    const pieces = splitSentences(long, 80);
    expect(pieces.every((p) => p.length <= 80)).toBe(true);
    expect(pieces.join(" ")).toBe(long);
    expect(pieces[0].endsWith(",")).toBe(true);
  });

  it("ignores empty text", () => {
    expect(splitSentences("   ")).toEqual([]);
  });
});
