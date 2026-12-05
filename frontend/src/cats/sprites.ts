/**
 * Pixel pets. Body plans ("kinds") and their poses come from scripts/cat_poses.py
 * (src/cats/poses.ts); each letter in a pose is a zone that a breed colours. Faces change per expression,
 * and fancy cats add a costume on top.
 */
import { HEIGHT, POSE_DATA, WIDTH } from "./poses";

export type Grid = (string | null)[][];
export type Kind = keyof typeof POSE_DATA.kinds;
export type Pose = keyof typeof POSE_DATA.kinds.cat;
export type Face = "open" | "blink" | "happy" | "sad" | "hungry" | "sleep";

export const SPRITE_WIDTH = WIDTH;
export const SPRITE_HEIGHT = HEIGHT;

const SHARED: Record<string, string> = {
  p: "#f4adb0", // inner ear
  k: "#f7b0ad", // blush
  M: "#c96e72", // mouth
  E: "#2b1f1c", // eyes
  R: "#d0545e", // open mouth
  X: "#8fd0ee", // tear
  N: "#3a2a24", // dog nose
  C: "#5aa95a", // collar
  G: "#f2c94c", // collar tag
};
// Zones a breed can leave out; they fall back to another zone's colour.
const FALLBACK: Record<string, string> = { e: "h", q: "B" };

type Costume = "shark" | "panda" | "towel";

interface Breed {
  zones: Record<string, string>;
  /** Body plan from scripts/cat_poses.py. Defaults to "cat". */
  kind?: Kind;
  /** The pose she settles into between idle actions. Defaults to sitting. */
  rest?: Pose;
  costume?: Costume;
  /** Sitting in the hot spring: the pool is drawn over the bottom of every pose. */
  water?: boolean;
  /** Poses this cat uses. Defaults to all of them. */
  poses?: Pose[];
}

/** coat, shade, stripe, white (muzzle/chest/paws), outline */
function coat(base: string, shade: string, stripe: string, white: string, outline: string, extra: Record<string, string> = {}) {
  return {
    h: base, B: base, t: base, s: shade,
    x: stripe, y: stripe, T: stripe,
    m: white, w: white, l: white,
    o: outline,
    ...extra,
  };
}

export const BREEDS: Record<string, Breed> = {
  // Starters
  nimbus: { zones: coat("#b6bac6", "#989cab", "#7e8394", "#f5f5f7", "#3d3a45") },
  // Imported pixel for pixel from the reference sprite, in its own colours.
  mochi: {
    kind: "puff",
    zones: coat("#ffffff", "#ffffff", "#ffffff", "#ffffff", "#000000", { p: "#c8a4a3", k: "#c8a4a3", E: "#000000", M: "#000000" }),
  },
  biscuit: { kind: "tabby", rest: "wave", zones: coat("#f0b26a", "#dc9550", "#d07e3a", "#fbe7c8", "#7a4423", { T: "#d07e3a" }) },
  pebble: {
    kind: "fluffy",
    zones: coat("#fbfbfb", "#e4e2e0", "#b7b3b0", "#ffffff", "#3b3633", { e: "#c9c5c2", p: "#f2b7b7", t: "#d9d6d3", y: "#aaa5a1" }),
  },
  toast: {
    rest: "loaf",
    zones: coat("#cbb9a7", "#b09c89", "#8c7867", "#ffffff", "#3f342d", { T: "#8c7867", t: "#cbb9a7" }),
  },
  // Unlocked by right answers
  pepper: { zones: coat("#3b3638", "#2c282a", "#3b3638", "#ffffff", "#1e1a1c", { E: "#e3c94a" }) },
  nori: {
    zones: coat("#fffaf3", "#eee5da", "#3b3433", "#ffffff", "#3b3330", {
      y: "#f09a3e", t: "#f09a3e", T: "#3b3433",
    }),
  },
  latte: {
    zones: coat("#f3e6d0", "#e1cfb3", "#f3e6d0", "#f8efe0", "#4f3529", {
      y: "#e6d3b6", m: "#8a6a55", e: "#6b4a3a", t: "#6b4a3a", T: "#4f3529", l: "#8a6a55", E: "#4b93d1", M: "#3a2a22",
    }),
  },
  smoky: { zones: coat("#8a94a3", "#727c8b", "#7b8595", "#9aa3b0", "#3a3f4a", { E: "#6f9f2e", T: "#6a7380" }) },
  kinako: {
    kind: "shiba",
    zones: coat("#e9a35a", "#d48b45", "#e9a35a", "#fdf1df", "#6b3a1f", { p: "#fde6cf", T: "#fdf1df", x: "#e9a35a" }),
  },
  sky: {
    kind: "husky",
    zones: coat("#ffffff", "#e3e6ea", "#ffffff", "#ffffff", "#2c2f38", {
      e: "#7b8494", p: "#f2c7c7", x: "#ffffff", q: "#7b8494", t: "#7b8494", T: "#ffffff", E: "#4f86c6", C: "#2f3e66", G: "#9fb5e0",
    }),
  },
  bean: {
    kind: "puppy",
    zones: coat("#f6e3c2", "#e7cfa8", "#c98b4f", "#fff6e6", "#6b4423", { e: "#c98b4f", q: "#c98b4f", t: "#f6e3c2" }),
  },
  waffle: {
    kind: "corgi",
    zones: coat("#bf7a3d", "#a5652f", "#bf7a3d", "#ffffff", "#4a2a17", {
      e: "#bf7a3d", p: "#fbe1c8", x: "#ffffff", C: "#f2cf5b", l: "#ffffff",
    }),
  },
  dumpling: {
    kind: "round",
    zones: coat("#ffffff", "#ece8e3", "#ffffff", "#ffffff", "#25201e", { e: "#f3efea", T: "#ffffff", t: "#ffffff" }),
  },
  // Fancy
  maple: {
    zones: coat("#fff6ea", "#b84e22", "#7a3a1d", "#fbe6cc", "#4a2c20", {
      x: "#fff6ea", B: "#d8612c", t: "#d8612c", l: "#7a3a1d",
    }),
    costume: "panda",
  },
  yuzu: {
    zones: coat("#f3a640", "#de8d3a", "#d77b2c", "#fff3e0", "#6b3a1f"),
    costume: "towel",
    water: true,
    poses: ["sit", "swish", "wave"],
  },
  chomp: {
    zones: coat("#f3a640", "#3a77a0", "#d77b2c", "#fffaf3", "#2b2f3a", {
      B: "#5b9fc8", y: "#4f8fb8", w: "#f4f8fa", t: "#5b9fc8", T: "#3a77a0", l: "#f3a640", E: "#2b4f6e",
    }),
    costume: "shark",
  },
};

const COSTUME_COLORS: Record<Costume, Record<string, string>> = {
  shark: { S: "#5b9fc8", D: "#3a77a0", W: "#ffffff", Z: "#1d2a33" },
  panda: { H: "#d8612c", F: "#fbe6cc", K: "#7a3a1d", Y: "#f4c27a", W: "#ffffff" },
  towel: { W: "#ffffff", G: "#d7dde4" },
};
const WATER_COLORS: Record<string, string> = { A: "#8fd0e6", S: "#d8f1f8", r: "#bdb6ab", R: "#d9ccb6", g: "#9bc34a" };

const LOCKED_FILL = "#e4ddd2";
const LOCKED_LINE = "#c3b8a8";

export function posesFor(key: string): Pose[] {
  return BREEDS[key]?.poses ?? (Object.keys(POSE_DATA.kinds.cat) as Pose[]);
}

export function restPoseFor(key: string): Pose {
  return BREEDS[key]?.rest ?? "sit";
}

/** Change the eyes and mouth for an expression. Eyes are 1 wide and 2 tall in every pose. */
function applyFace(zones: string[][], face: Face) {
  const eyeCols = new Map<number, number>();
  zones.forEach((row, r) =>
    row.forEach((z, c) => {
      if (z === "E" && !eyeCols.has(c)) eyeCols.set(c, r);
    }),
  );
  const cols = [...eyeCols.keys()];
  const middle = cols.reduce((a, b) => a + b, 0) / (cols.length || 1);

  for (const [c, top] of eyeCols) {
    const bottom = top + 1;
    const out = c < middle ? -1 : 1;
    if (face === "blink" || face === "sleep") {
      zones[top][c] = "h";
      zones[bottom][c + out] = "E";
    } else if (face === "happy") {
      zones[bottom][c] = "h";
      zones[bottom][c - 1] = "E";
      zones[bottom][c + 1] = "E";
    } else if (face === "sad") {
      zones[bottom + 1][c] = "X";
    }
  }
  if (face === "happy" || face === "hungry") {
    zones.forEach((row) => row.forEach((z, c) => z === "M" && (row[c] = "R")));
  }
}

function colorFor(breed: Breed, zone: string): string {
  return breed.zones[zone] ?? SHARED[zone] ?? (FALLBACK[zone] ? colorFor(breed, FALLBACK[zone]) : breed.zones.h);
}

const cache = new Map<string, Grid>();

/** The colour grid for one cat, in one pose, with one expression. */
export function catGrid(key: string, pose: Pose = "sit", face: Face = "open", locked = false): Grid {
  const id = `${key}|${pose}|${face}|${locked}`;
  const hit = cache.get(id);
  if (hit) return hit;

  const breed = BREEDS[key] ?? BREEDS.nimbus;
  const data = POSE_DATA.kinds[breed.kind ?? "cat"][pose];
  const zones = data.rows.map((row) => row.split(""));
  if (!locked) applyFace(zones, face);

  const grid: Grid = zones.map((row) =>
    row.map((z) => (z === "." ? null : colorFor(breed, z))),
  );

  const paint = (rows: readonly string[], top: number, left: number, colors: Record<string, string>) =>
    rows.forEach((row, r) =>
      row.split("").forEach((ch, c) => {
        const y = top + r;
        const x = left + c;
        if (ch === " " || y < 0 || x < 0 || y >= HEIGHT || x >= WIDTH) return;
        grid[y][x] = ch === "_" ? null : ch === "o" ? breed.zones.o : colors[ch];
      }),
    );

  if (breed.costume) {
    const [dy, dx] = POSE_DATA.costumeOrigin;
    paint(POSE_DATA.costumes[breed.costume], data.head[0] + dy, data.head[1] + dx, COSTUME_COLORS[breed.costume]);
  }
  if (breed.water) paint(POSE_DATA.hotSpring, 0, 0, WATER_COLORS);

  const result = locked
    ? grid.map((row) => row.map((c) => (c === null ? null : c === breed.zones.o ? LOCKED_LINE : LOCKED_FILL)))
    : grid;
  cache.set(id, result);
  return result;
}

// ---- Food bowl ----

const BOWL = [
  ".oooooooooooo.",
  "orrrrrrrrrrrro",
  ".obbbbbbbbbbo.",
  ".obbbbbbbbbbo.",
  "..obbbbbbbbo..",
  "...oooooooo...",
];
const PILE: [number, number][] = [
  [2, 3], [2, 5], [2, 7], [2, 9], [2, 11], [2, 4], [2, 6], [2, 8], [2, 10],
  [1, 4], [1, 6], [1, 8], [1, 10], [1, 5], [1, 7], [1, 9], [0, 6], [0, 8], [0, 7],
];
export const KIBBLE = "#a85f2a";
export const BOWL_CAPACITY = PILE.length;

export function bowlGrid(kibble: number): Grid {
  const colors: Record<string, string> = { o: "#4a2c20", r: "#7fc0de", b: "#3f8fbf" };
  const grid: Grid = [
    ...Array.from({ length: 3 }, () => Array<string | null>(BOWL[0].length).fill(null)),
    ...BOWL.map((row) => row.split("").map((z) => (z === "." ? null : colors[z]))),
  ];
  PILE.slice(0, Math.max(0, Math.min(kibble, PILE.length))).forEach(([r, c]) => (grid[r][c] = KIBBLE));
  return grid;
}
