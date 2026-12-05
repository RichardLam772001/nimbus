import { describe, expect, it } from "vitest";
import { speechChunks, splitSentences } from "./sentences";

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

  it("joins short sentences for the natural voice, keeping the first on its own", () => {
    expect(speechChunks("The nervous system consists of: Brain. Spinal cord. 12 pairs of cranial nerves. 31 pairs of spinal nerves.")).toEqual([
      "The nervous system consists of: Brain.",
      "Spinal cord. 12 pairs of cranial nerves. 31 pairs of spinal nerves.",
    ]);
    const long = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} is here.`).join(" ");
    const chunks = speechChunks(long);
    expect(chunks[0]).toBe("Sentence number 1 is here.");
    expect(chunks.every((c) => c.length <= 160)).toBe(true);
    expect(chunks.join(" ")).toBe(long);
    expect(speechChunks("")).toEqual([]);
  });

  it("starts a long first sentence with its opening phrase", () => {
    expect(speechChunks("Nervous system: Responsible for sensing information, processing it, and producing a response.")).toEqual([
      "Nervous system:",
      "Responsible for sensing information, processing it, and producing a response.",
    ]);
    expect(speechChunks("Short one, really.")).toEqual(["Short one, really."]);
  });
});
