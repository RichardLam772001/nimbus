/**
 * People's progress lives in localStorage, so these tests pin down that every
 * release can read what earlier releases wrote, and never throws it away.
 * release-1.json is exactly the shape the first public release saves.
 */
import { beforeEach, describe, expect, it } from "vitest";
import release1 from "./fixtures/release-1.json";
import { localApi } from "./localApi";
import { BACKUP_PREFIX, load, migrate, reset, SCHEMA, STORAGE_KEY } from "./store";

const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY)!);
const backups = () => Object.keys(localStorage).filter((k) => k.startsWith(BACKUP_PREFIX));
const write = (value: unknown) => localStorage.setItem(STORAGE_KEY, typeof value === "string" ? value : JSON.stringify(value));

/** How the first public release reads storage. If this ever fails, that release would wipe the data. */
const release1CanRead = (raw: string) => JSON.parse(raw).version === 1;

beforeEach(() => localStorage.clear());

describe("progress from the first public release", () => {
  it("keeps every study set, answer count, cat and name", async () => {
    write(release1);
    const cats = await localApi.cats();
    // Everything from release 1 is kept; later releases only add fields with starting values.
    expect(cats.progress).toEqual({ ...release1.progress, pets_banked: 0 });
    expect(cats.cats.find((c) => c.key === "biscuit")).toMatchObject({ name: "Sir Biscuit", unlocked: true, kibble_eaten: 7, pets: 0 });
    expect(cats.cats.find((c) => c.key === "biscuit")!.happiness).toBeGreaterThan(0);
    const deck = await localApi.deck(7);
    expect(deck.title).toBe("Neuro week 2");
    expect(deck.questions.find((q) => q.id === 700)).toMatchObject({ times_seen: 3, times_correct: 2 });
    expect(deck.guide).toBe("");
  });

  it("is upgraded in place, and stays readable by the first release", async () => {
    write(release1);
    await localApi.decks();
    const after = stored();
    expect(after.schema).toBe(SCHEMA);
    expect(after.version).toBe(1);
    expect(release1CanRead(localStorage.getItem(STORAGE_KEY)!)).toBe(true);
    expect(after.decks[0].questions[1].accepted).toEqual(["neuron"]);
  });

  it("carries on counting from where it was", async () => {
    write(release1);
    const result = await localApi.answer(700, "Electrical signals");
    expect(result.progress.total_correct).toBe(13);
    expect(result.cat.key).toBe("biscuit");
    expect(stored().decks[0].questions[0].times_seen).toBe(4);
  });

  it("never replaces existing progress with the starting snapshot", async () => {
    write(release1);
    await localApi.decks();
    expect((await localApi.decks()).map((d) => d.title)).toEqual(["Neuro week 2"]);
  });
});

describe("data written by a newer release (an old tab left open)", () => {
  it("is not downgraded, and fields this release doesn't know survive a write", async () => {
    write({ ...release1, schema: SCHEMA + 5, future: { badges: ["early bird"] }, decks: [{ ...release1.decks[0], audio: { voice: "Ava" } }] });
    await localApi.answer(700, "Electrical signals");
    const after = stored();
    expect(after.schema).toBe(SCHEMA + 5);
    expect(after.future).toEqual({ badges: ["early bird"] });
    expect(after.decks[0].audio).toEqual({ voice: "Ava" });
    expect(after.progress.total_correct).toBe(13);
  });
});

describe("damaged or partial data", () => {
  it("backs up data it can't read instead of losing it", () => {
    write("{not json");
    const state = load();
    expect(state.decks.length).toBeGreaterThanOrEqual(0);
    expect(backups()).toHaveLength(1);
    expect(JSON.parse(localStorage.getItem(backups()[0])!).raw).toBe("{not json");
  });

  it("fills in missing fields so the app keeps working", async () => {
    write({ version: 1, progress: { total_correct: 3 }, decks: [{ id: 1, title: "Bare", questions: [{ id: 5, kind: "mc", prompt: "Q?", choices: ["a", "b", "c", "d"], answer: "a" }] }] });
    const result = await localApi.answer(5, "a");
    expect(result.correct).toBe(true);
    expect(result.progress).toMatchObject({ total_correct: 4, kibble_total: 1 });
    expect((await localApi.deck(1)).questions[0]).toMatchObject({ times_seen: 1, times_correct: 1 });
  });

  it("backs up before a reset", () => {
    write(release1);
    reset();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(JSON.parse(JSON.parse(localStorage.getItem(backups()[0])!).raw).progress.total_correct).toBe(12);
  });
});

describe("migrations", () => {
  it("run once, in order, and are skipped when already current", () => {
    const state = structuredClone(release1) as Record<string, unknown>;
    expect(migrate(state)).toBe(true);
    expect(state.schema).toBe(SCHEMA);
    expect(migrate(state)).toBe(false);
  });
});
