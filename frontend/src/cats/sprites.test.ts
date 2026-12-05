import { describe, expect, it } from "vitest";
import { BREEDS, BOWL_CAPACITY, bowlGrid, catGrid, KIBBLE, posesFor, SPRITE_HEIGHT, SPRITE_WIDTH, type Face } from "./sprites";

const count = (grid: (string | null)[][], color: string) => grid.flat().filter((c) => c === color).length;
const FACES: Face[] = ["open", "blink", "happy", "sad", "hungry", "sleep"];
const EYE = "#2b1f1c";

describe("cat sprites", () => {
  it.each(Object.keys(BREEDS))("%s draws every pose and face at full size", (key) => {
    for (const pose of posesFor(key)) {
      for (const face of FACES) {
        const grid = catGrid(key, pose, face);
        expect(grid).toHaveLength(SPRITE_HEIGHT);
        grid.forEach((row) => expect(row).toHaveLength(SPRITE_WIDTH));
        expect(grid.flat().every((c) => c === null || /^#[0-9a-f]{6}$/i.test(c))).toBe(true);
      }
    }
  });

  it("has two 1x2 eyes when open, and changes them for other faces", () => {
    expect(count(catGrid("biscuit", "sit", "open"), EYE)).toBe(4);
    expect(count(catGrid("biscuit", "sit", "blink"), EYE)).toBe(4); // a 2-pixel line per eye
    expect(count(catGrid("biscuit", "sit", "happy"), EYE)).toBe(6); // a 3-pixel ^ per eye
    expect(catGrid("biscuit", "sit", "happy")).not.toEqual(catGrid("biscuit", "sit", "open"));
  });

  it("gives a sad cat tears and a happy one an open mouth", () => {
    expect(count(catGrid("nimbus", "sit", "sad"), "#8fd0ee")).toBe(2);
    expect(count(catGrid("nimbus", "sit", "happy"), "#d0545e")).toBeGreaterThan(0);
    expect(count(catGrid("nimbus", "sit", "open"), "#d0545e")).toBe(0);
  });

  it("uses flat colour, with each breed's own outline", () => {
    expect(count(catGrid("mochi", "sit"), "#000000")).toBeGreaterThan(40);
    expect(count(catGrid("biscuit", "sit"), "#7a4423")).toBeGreaterThan(40);
  });

  it("shows a locked cat as a two-colour silhouette", () => {
    expect(new Set(catGrid("chomp", "sit", "open", true).flat().filter(Boolean)).size).toBe(2);
  });

  it("dresses fancy cats in their costumes in every pose", () => {
    for (const pose of posesFor("chomp")) expect(count(catGrid("chomp", pose), "#5b9fc8")).toBeGreaterThan(30);
    expect(count(catGrid("nimbus", "sit"), "#5b9fc8")).toBe(0);
  });

  it("draws each animal from the reference sheet with its own features", () => {
    expect(count(catGrid("waffle", "sit"), "#f2cf5b")).toBeGreaterThan(10); // corgi's yellow bandana
    expect(count(catGrid("kinako", "sit"), "#5aa95a")).toBeGreaterThan(3); // shiba's green collar
    expect(count(catGrid("sky", "sit"), "#4f86c6")).toBe(4); // husky's blue eyes
    expect(count(catGrid("sky", "sit"), "#7b8494")).toBeGreaterThan(20); // grey cap, patch and tail
    expect(count(catGrid("bean", "sit"), "#c98b4f")).toBeGreaterThan(20); // floppy brown ears and patch
    expect(count(catGrid("dumpling", "sit"), "#3a2a24")).toBe(0); // the puffball has no dog nose
    expect(count(catGrid("kinako", "sit"), "#3a2a24")).toBe(2); // the shiba does
  });

  it("draws Mochi exactly like the reference sprite", async () => {
    const { POSE_DATA } = await import("./poses");
    const rows = POSE_DATA.kinds.puff.sit.rows.filter((r) => r.trim().replace(/\./g, ""));
    // The reference is 28 x 25 with 2 ear pixels, 2 blush pixels, 1x2 eyes and a 2-pixel mouth.
    expect(rows).toHaveLength(25);
    const all = rows.join("");
    expect(all.match(/p/g)).toHaveLength(2);
    expect(all.match(/k/g)).toHaveLength(2);
    expect(all.match(/E/g)).toHaveLength(4);
    expect(all.match(/M/g)).toHaveLength(2);
    // Every pose is the same exact drawing; only the face and whole-body motion change.
    for (const pose of ["swish", "wave", "loaf", "curl"] as const) {
      expect(POSE_DATA.kinds.puff[pose].rows).toEqual(POSE_DATA.kinds.puff.sit.rows);
    }
  });

  it("gives Toast and Biscuit their own resting poses", async () => {
    const { restPoseFor } = await import("./sprites");
    expect(restPoseFor("toast")).toBe("loaf");
    expect(restPoseFor("biscuit")).toBe("wave");
    expect(restPoseFor("nimbus")).toBe("sit");
  });

  it("keeps the hot spring cat sitting in the water", () => {
    expect(posesFor("yuzu")).toEqual(["sit", "swish", "wave"]);
    expect(count(catGrid("yuzu", "sit"), "#8fd0e6")).toBeGreaterThan(100);
  });
});

describe("bowl", () => {
  it("piles kibble up to capacity", () => {
    expect(count(bowlGrid(0), KIBBLE)).toBe(0);
    expect(count(bowlGrid(4), KIBBLE)).toBe(4);
    expect(count(bowlGrid(999), KIBBLE)).toBe(BOWL_CAPACITY);
  });
});
