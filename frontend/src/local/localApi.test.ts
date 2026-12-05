import { beforeEach, describe, expect, it } from "vitest";
import { chatgptPrompt, localApi } from "./localApi";
import { fillIsCorrect, normalize, similarity } from "./rules";
import { STORAGE_KEY } from "./store";
import { cleanCaptions } from "./files";

const REPLY = {
  kept: [
    { id: 1, point: "Neurons carry signals.", excerpt: "neurons", source: "Pasted text", topic: "Neurons" },
    { id: 2, point: "Glia support neurons.", excerpt: "glia", source: "Pasted text", topic: "Glia" },
  ],
  left_out: [{ excerpt: "My cat is called Axon", source: "Pasted text", category: "tangent", reason: "A story." }],
  questions: [
    { type: "mc", prompt: "What supports neurons?", choices: ["Glia", "Axons", "Bones", "Blood"], answer: "Glia", explanation: "Glia.", point_ids: [2] },
    { type: "fill", prompt: "____ carry signals.", answer: "Neurons", accepted: ["neuron"], explanation: "Neurons.", point_ids: [1] },
  ],
};

const form = (fields: Record<string, string>, files: File[] = []) => {
  const f = new FormData();
  Object.entries(fields).forEach(([k, v]) => f.set(k, v));
  files.forEach((file) => f.append("files", file));
  return f;
};

beforeEach(() => localStorage.clear());

describe("local API", () => {
  it("starts from the exported database, including the nervous system question", async () => {
    const decks = await localApi.decks();
    expect(decks.length).toBeGreaterThan(0);
    const deck = await localApi.deck(decks[0].id);
    const q = deck.questions.find((x) => x.prompt.includes("three general functions of the nervous system"));
    expect(q?.answer).toBe("Sense, process, respond.");
    expect(q).not.toHaveProperty("accepted"); // stored for grading, not sent to the page
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).decks).toHaveLength(decks.length);
  });

  it("grades answers, feeds the chosen cat and remembers it", async () => {
    const deck = await localApi.deck((await localApi.decks())[0].id);
    const q = deck.questions.find((x) => x.kind === "mc")!;
    await localApi.feedNext("mochi");
    const before = (await localApi.cats()).progress;

    const right = await localApi.answer(q.id, q.answer);
    expect(right).toMatchObject({ correct: true, kibble_earned: 1 });
    expect(right.cat).toMatchObject({ key: "mochi", mood: "happy" });
    expect(right.progress.total_correct).toBe(before.total_correct + 1);

    const wrong = await localApi.answer(q.id, "definitely not it");
    expect(wrong).toMatchObject({ correct: false, kibble_earned: 0 });
    expect(wrong.cat.mood).toBe("sad");

    // Reloading reads the same state back from localStorage.
    expect((await localApi.cats()).progress.total_wrong).toBe(before.total_wrong + 1);
    expect((await localApi.deck(deck.id)).questions.find((x) => x.id === q.id)?.times_seen).toBe(q.times_seen + 2);
  });

  it("unlocks a cat when you cross its threshold", async () => {
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") ?? (await localApi.cats(), JSON.parse(localStorage.getItem(STORAGE_KEY)!));
    state.progress.total_correct = 9;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    const deck = await localApi.deck((await localApi.decks())[0].id);
    const q = deck.questions.find((x) => x.kind === "mc")!;
    const result = await localApi.answer(q.id, q.answer);
    expect(result.unlocked.map((c) => c.key)).toEqual(["pepper"]);
    expect((await localApi.feedNext("pepper")).progress.active_cat).toBe("pepper");
  });

  it("builds the ChatGPT prompt and turns the pasted reply into a study set", async () => {
    const vtt = new File(["WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nNeurons fire.\n"], "week1.vtt");
    const built = await localApi.deckPrompt(form({ pasted_text: "Glia support neurons.", include_fill: "false", count: "8" }, [vtt]));
    expect(built.prompt).toContain('=== SOURCE: "week1.vtt" (type: transcript) ===\nNeurons fire.');
    expect(built.prompt).toContain("Write 8 questions");
    expect(built.prompt).toContain("Use only multiple choice");
    expect(built.prompt).not.toContain("<<<");

    const reply = "Here you go!\n```json\n" + JSON.stringify(REPLY) + "\n```";
    const deck = await localApi.importDeck({ title: "Neuro", include_mc: true, include_fill: true, sources: built.sources, reply });
    expect(deck).toMatchObject({ title: "Neuro", question_count: 2, kept_count: 2, left_out_count: 1 });
    expect(deck.questions.find((q) => q.kind === "fill")?.topic).toBe("Neurons");
    expect((await localApi.decks())[0].title).toBe("Neuro");

    const fill = deck.questions.find((q) => q.kind === "fill")!;
    expect((await localApi.answer(fill.id, "neuron")).correct).toBe(true); // accepted alternative
  });

  it("explains bad replies and unsupported files", async () => {
    const sources = [{ name: "Pasted text", kind: "notes" as const, text: "x" }];
    await expect(localApi.importDeck({ title: "X", include_mc: true, include_fill: true, sources, reply: "no idea" })).rejects.toThrow(
      "Couldn't find the study set",
    );
    await expect(localApi.deckPrompt(form({}, [new File(["%PDF"], "slides.pdf")]))).rejects.toThrow("paste it instead");
    await expect(localApi.createDeck(new FormData())).rejects.toThrow("With ChatGPT");
  });

  it("deletes study sets", async () => {
    const [first] = await localApi.decks();
    await localApi.deleteDeck(first.id);
    await expect(localApi.deck(first.id)).rejects.toThrow("doesn't exist");
  });
});

describe("browser ports of the server rules", () => {
  it("normalizes and forgives small typos like the server", () => {
    expect(normalize("  The Mitochondria! ")).toBe("mitochondria");
    expect(similarity("mitochondira", "mitochondria")).toBeGreaterThan(0.88);
    expect(fillIsCorrect("mitochondira", "mitochondria", [])).toBe(true);
    expect(fillIsCorrect("DNB", "DNA", [])).toBe(false);
    expect(fillIsCorrect("1945", "1944", [])).toBe(false);
  });

  it("cleans captions like the server", () => {
    expect(cleanCaptions("WEBVTT\n\n1\n00:00:01.000 --> 00:00:02.000\n<c>Hi</c> there\n\n2\n00:00:02.000 --> 00:00:03.000\n<c>Hi</c> there\n")).toBe("Hi there");
  });

  it("keeps text with $ signs intact in the prompt", () => {
    const prompt = chatgptPrompt([{ name: "a", kind: "notes", text: "costs $& $1 dollars" }], 5, ["mc", "fill"]);
    expect(prompt).toContain("costs $& $1 dollars");
  });
});

describe("study guides in the browser version", () => {
  it("builds the guide prompt from the study set's material and saves the pasted guide", async () => {
    const [first] = await localApi.decks();
    const { prompt, chars } = await localApi.guidePrompt(first.id);
    expect(prompt).toContain("## Quick review");
    expect(prompt).toContain("won't be on the");
    expect(prompt).toContain("=== SOURCE:");
    expect(prompt).not.toContain("<<<");
    expect(chars).toBe(prompt.length);

    const reply = "Here's your guide!\n```markdown\n# Neurons\n- **Neurons** carry signals\n```\nHope it helps.";
    const deck = await localApi.saveGuide(first.id, reply);
    expect(deck.guide).toBe("# Neurons\n- **Neurons** carry signals");
    expect((await localApi.deck(first.id)).guide).toBe(deck.guide);
  });

  it("rejects an empty guide and has no in-app writer", async () => {
    const [first] = await localApi.decks();
    await expect(localApi.saveGuide(first.id, "   ")).rejects.toThrow("Paste the study guide");
    await expect(localApi.generateGuide(first.id)).rejects.toThrow("ChatGPT");
  });

  it("earns pets instead of kibble when she's full, and spends them on her", async () => {
    const deck = await localApi.deck((await localApi.decks())[0].id);
    const q = deck.questions.find((x) => x.kind === "mc")!;
    const state = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    state.cats.nimbus.fullness = 95;
    state.cats.nimbus.updated_at = Date.now();
    state.progress.active_cat = "nimbus";
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));

    const right = await localApi.answer(q.id, q.answer);
    expect(right).toMatchObject({ correct: true, kibble_earned: 0, pets_earned: 1 });
    expect(right.progress.pets_banked).toBe(1);
    expect(right.cat.fullness).toBeCloseTo(95, 0);

    const happyBefore = right.cat.happiness!;
    const petted = await localApi.petCat("nimbus", "belly_rub");
    expect(petted.cat.happiness).toBeCloseTo(Math.min(happyBefore + 10, 100), 0);
    expect(petted.cat.pets).toBe(1);
    expect(petted.progress.pets_banked).toBe(0);
    await expect(localApi.petCat("nimbus", "head_pat")).rejects.toThrow("Answer a question right");
  });

  it("adds more questions from ChatGPT's reply, skipping repeats", async () => {
    const made = await localApi.importDeck({ title: "Neuro", include_mc: true, include_fill: true, reply: JSON.stringify(REPLY), sources: [{ name: "Pasted text", kind: "notes", text: "Neurons carry signals. Glia support neurons." }] });
    const { prompt } = await localApi.moreQuestionsPrompt(made.id, 6);
    expect(prompt).toContain("Write 6 questions");
    expect(prompt).toContain("1. [Neurons] Neurons carry signals.");
    expect(prompt).toContain("2. [Glia] Glia support neurons.");
    expect(prompt).toContain("- What supports neurons?");
    expect(prompt).not.toContain("<<<");

    const fresh = { type: "mc", prompt: "Which cells carry signals?", choices: ["Neurons", "Glia", "Fat", "Bone"], answer: "Neurons", explanation: "", point_ids: [1] };
    const repeat = { ...REPLY.questions[0] };
    const result = await localApi.importMoreQuestions(made.id, "```json\n" + JSON.stringify({ questions: [fresh, repeat] }) + "\n```");
    expect(result.added).toBe(1);
    expect(result.deck.questions.map((q) => q.prompt)).toEqual(["What supports neurons?", "____ carry signals.", "Which cells carry signals?"]);
    expect(result.deck.questions[2].topic).toBe("Neurons");
    await expect(localApi.importMoreQuestions(made.id, "no json here")).rejects.toThrow("Couldn't find the questions");
  });
});

