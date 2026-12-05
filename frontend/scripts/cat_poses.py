"""Generate the pet pose sprites in src/cats/poses.ts.

Each pose is built from layers (tail, body, head, accessories, raised paw). Every
layer gets its own 1-pixel outline, and later layers draw over earlier ones. That
gives clean pixel-art outlines between the head and body, the legs, and so on.

    uv run --with pillow python scripts/cat_poses.py            # write src/cats/poses.ts
    uv run --with pillow python scripts/cat_poses.py out.png    # also save a preview sheet

A "kind" is a body plan (head shape, tail, accessory). Breeds in sprites.ts pick a
kind and colour its zones:
  o outline   h face/head   e ears and cap   p inner ear   x forehead marking
  E eye       k blush       M mouth          N nose        m muzzle
  B body      s shade       y stripes        q patch       w chest/belly   l paws
  t tail      T tail tip    C collar/bandana G collar tag
"""

import json
import math
import sys
from pathlib import Path

W, H = 32, 26

# ---- Heads (fill only; the outline is added around them) ----

CAT_HEAD = [
    "ee..........ee",
    "epe........epe",
    "eppehhhhhheppe",
    "hhhhhhxxhhhhhh",
    "hhhhhhhhhhhhhh",
    "hhhEhhhhhhEhhh",
    "hhhEhhhhhhEhhh",
    "hkkhmmMMmmhkkh",
    "hhhhmmmmmmhhhh",
    ".hhhhmmmmhhhh.",
]

POINTY_HEAD = [
    ".e..........e.",
    "ee..........ee",
    "epe........epe",
    "eppe......eppe",
    "eppeeeeeeeeppe",
    "eeeeeexxeeeeee",
    "hhhEhhxxhhEhhh",
    "hhhEhmmmmhEhhh",
    "hkkhmmNNmmhkkh",
    "hhhhmmMMmmhhhh",
    ".hhhmmmmmmhhh.",
    "..hhhhhhhhhh..",
]

# Floppy ears hang beside the face; the brown patch on top is lopsided on purpose.
FLOPPY_HEAD = [
    "....hhhhxxxx....",
    "..hhhhhhhxxxhh..",
    ".eeehhhhhhhheee.",
    "eeeehhhhhhhheeee",
    "eeeehEhhhhEheeee",
    "eeeehEhmmhEheeee",
    ".eeekhmNNmhkeee.",
    ".eeehhmMMmhheee.",
    "..eehhmmmmhhee..",
    "...hhhhhhhhhh...",
]

ROUND_HEAD = [
    "...hhhhhhhh...",
    ".ehhhhhhhhhhe.",
    "eehhhhhhhhhhee",
    "ehhhhhhhhhhhhe",
    "hhhhhhhhhhhhhh",
    "hhhEhhhhhhEhhh",
    "hhhEhhhhhhEhhh",
    "hkkhhhMMhhhkkh",
    "hhhhhhhhhhhhhh",
    ".hhhhhhhhhhhh.",
]

for _name, _head in {"cat": CAT_HEAD, "pointy": POINTY_HEAD, "floppy": FLOPPY_HEAD, "round": ROUND_HEAD}.items():
    assert len({len(r) for r in _head}) == 1, _name
    if _name != "floppy":
        assert all(r == r[::-1] for r in _head), _name


class Layer:
    def __init__(self):
        self.cells: dict[tuple[int, int], str] = {}

    def set(self, r, c, zone):
        if 0 <= r < H and 0 <= c < W:
            self.cells[(r, c)] = zone

    def rect(self, c0, r0, c1, r1, zone, cut=()):
        """Filled rectangle. `cut` trims corners row by row, e.g. (2, 1) for a rounded look."""
        for r in range(r0, r1 + 1):
            for c in range(c0, c1 + 1):
                top, bottom = r - r0, r1 - r
                trim = max(cut[top] if top < len(cut) else 0, cut[bottom] if bottom < len(cut) else 0)
                if c0 + trim <= c <= c1 - trim:
                    self.set(r, c, zone)
        return self

    def ellipse(self, cx, cy, rx, ry, zone):
        for r in range(H):
            for c in range(W):
                if ((c + 0.5 - cx) / rx) ** 2 + ((r + 0.5 - cy) / ry) ** 2 <= 1:
                    self.set(r, c, zone)
        return self

    def points(self, pts, zone):
        for r, c in pts:
            self.set(r, c, zone)
        return self

    def recolor(self, test, zone):
        for (r, c), z in list(self.cells.items()):
            if test(r, c, z):
                self.cells[(r, c)] = zone
        return self

    def outline(self):
        out = set()
        for (r, c) in self.cells:
            for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                n = (r + dr, c + dc)
                if n not in self.cells and 0 <= n[0] < H and 0 <= n[1] < W:
                    out.add(n)
        return out


def compose(*layers, marks=()):
    """Stack layers (outline first, then fill). `marks` are (row, col, zone) touch-ups."""
    grid = [["." for _ in range(W)] for _ in range(H)]
    for layer in layers:
        if layer is None:
            continue
        for r, c in layer.outline():
            grid[r][c] = "o"
        for (r, c), z in layer.cells.items():
            grid[r][c] = z
    for r, c, z in marks:
        if 0 <= r < H and 0 <= c < W:
            grid[r][c] = z
    return ["".join(row) for row in grid]


def head_layer(head, r0, c0):
    layer = Layer()
    for r, row in enumerate(head):
        for c, z in enumerate(row):
            if z != ".":
                layer.set(r0 + r, c0 + c, z)
    return layer


def shade(layer, zones=("B",)):
    """Darken the right edge and the bottom row of a body."""
    rows: dict[int, list[int]] = {}
    for (r, c), z in layer.cells.items():
        if z in zones:
            rows.setdefault(r, []).append(c)
    if not rows:
        return
    bottom = max(rows)
    for r, cols in rows.items():
        layer.cells[(r, max(cols))] = "s"
        if r == bottom:
            for c in cols:
                layer.cells[(r, c)] = "s"


def stripes(layer, rows, width=2):
    """Short tabby stripes coming in from the right edge on the given rows."""
    for r in rows:
        cols = sorted(c for (rr, c), z in layer.cells.items() if rr == r and z in ("B", "s"))
        for c in cols[-1 - width : -1]:
            layer.cells[(r, c)] = "y"


# ---- Tails. Each takes the cell where it leaves the body, and whether it's mid-swish. ----

def tail_thin(r, c, swish=False):
    path = ([(0, 0), (0, 1), (-1, 1), (-1, 2), (-2, 2), (-2, 3), (-3, 3), (-3, 4), (-4, 3), (-4, 4), (-5, 3), (-5, 4),
             (-6, 3), (-6, 4), (-7, 2), (-7, 3), (-8, 2), (-8, 3)]
            if not swish else
            [(0, 0), (0, 1), (0, 2), (-1, 2), (-1, 3), (-1, 4), (-2, 4), (-2, 5), (-3, 5), (-3, 6), (-4, 6), (-4, 7),
             (-5, 6), (-5, 7), (-6, 6), (-6, 7)])
    layer = Layer()
    for i, (dr, dc) in enumerate(path):
        layer.set(r + dr, c + dc, "T" if i >= len(path) - 4 else ("y" if ((r + dr) // 2) % 2 == 0 else "t"))
    return layer


def tail_long(r, c, swish=False):
    """Lies along the ground, then curls up at the end (the orange tabby)."""
    layer = Layer()
    for dc in range(0, 7):
        for dr in (0, 1):
            layer.set(r + dr, c + dc, "y" if dc % 2 == 0 else "t")
    lift = 1 if swish else 0
    for i, (dr, dc) in enumerate([(-1, 6), (-1, 7), (-2, 7), (-2, 8), (-3, 8), (-3, 7 + lift), (-4, 7 + lift)]):
        layer.set(r + dr, c + dc, "T" if i >= 5 else ("y" if i % 2 else "t"))
    return layer


def tail_plume(r, c, swish=False):
    """A big fluffy striped tail standing up behind (the grey and white fluff)."""
    cx, cy = c + 3.0 + (1 if swish else 0), r - 5.0 - (1 if swish else 0)
    layer = Layer().ellipse(cx, cy, 3.6, 5.8, "t")
    return layer.recolor(lambda rr, cc, z: (rr - int(cy)) % 3 == 0, "y")


def tail_flag(r, c, swish=False):
    """Held up like a flag with a white tip (the husky)."""
    cx, cy = c + 2.0 + (1 if swish else 0), r - 4.5
    layer = Layer().ellipse(cx, cy, 2.2, 4.6, "t")
    top = min(rr for rr, _ in layer.cells)
    return layer.recolor(lambda rr, cc, z: rr <= top + 1, "T")


def tail_curl(r, c, swish=False):
    """Curled over the back with a white tip (the shiba and the puffball)."""
    cy, cx = r - 3.5 - (1 if swish else 0), c + 1.5
    layer = Layer()
    for rr in range(H):
        for cc in range(W):
            if 1.0 <= math.hypot(cc + 0.5 - cx, rr + 0.5 - cy) <= 2.7:
                layer.set(rr, cc, "t")
    return layer.recolor(lambda rr, cc, z: cc <= cx - 1 and rr <= cy, "T")


def tail_stub(r, c, swish=False):
    lift = 1 if swish else 0
    return Layer().rect(c, r - 1 - lift, c + 1, r - lift, "t")


def tail_wag(r, c, swish=False):
    path = [(0, 0), (-1, 1), (-2, 1), (-3, 2), (-4, 2), (-5, 3)] if not swish else [(0, 0), (-1, 1), (-1, 2), (-2, 3), (-3, 3), (-3, 4)]
    layer = Layer()
    for dr, dc in path:
        layer.set(r + dr, c + dc, "t")
        layer.set(r + dr, c + dc + 1, "t")
    return layer


TAILS = {"thin": tail_thin, "long": tail_long, "plume": tail_plume, "flag": tail_flag,
         "curl": tail_curl, "stub": tail_stub, "wag": tail_wag, "none": None}


# ---- Accessories, placed under the chin. hb: bottom row of the head, hc: its centre column ----

def collar(hb, hc):
    layer = Layer().rect(hc - 3, hb + 2, hc + 2, hb + 2, "C")
    layer.set(hb + 3, hc, "G")
    layer.set(hb + 3, hc - 1, "G")
    return layer


def bandana(hb, hc):
    layer = Layer()
    for i, half in enumerate((4, 3, 2, 1)):
        layer.rect(hc - half, hb + 2 + i, hc + half - 1, hb + 2 + i, "C")
    return layer


ACCESSORIES = {"collar": collar, "bandana": bandana, None: None}


# ---- Kinds (body plans) ----

KINDS = {
    "cat": dict(head=CAT_HEAD, tail="thin"),
    "tabby": dict(head=CAT_HEAD, tail="long", head_stripes=True),
    "fluffy": dict(head=CAT_HEAD, tail="plume", cap=True),
    "puff": dict(head=None, tail="none", imported="sprites/mochi.txt"),
    "shiba": dict(head=POINTY_HEAD, tail="curl", accessory="collar"),
    "husky": dict(head=POINTY_HEAD, tail="flag", accessory="collar", patch=True),
    "corgi": dict(head=POINTY_HEAD, tail="stub", accessory="bandana"),
    "puppy": dict(head=FLOPPY_HEAD, tail="wag", accessory="collar", patch=True),
    "round": dict(head=ROUND_HEAD, tail="curl"),
}


def head_origin(head, bottom_row, centre_col):
    return bottom_row - len(head) + 1, centre_col - len(head[0]) // 2


def decorate_head(kind, layer):
    spec = KINDS[kind]
    top = min(r for r, _ in layer.cells)
    left = min(c for _, c in layer.cells)
    if spec.get("head_stripes"):
        # Short vertical forehead stripes, like the orange tabby.
        layer.recolor(lambda r, c, z: z == "h" and r in (top + 3, top + 4) and c - left in (4, 6, 7, 9), "x")
    if spec.get("cap"):
        # Grey cap over the ears and top of the head, white face (the fluffy grey and white cat).
        layer.recolor(lambda r, c, z: z in ("h", "x") and r <= top + 3, "e")
    return layer


def sit(kind, swish=False, raised=False):
    spec = KINDS[kind]
    head = spec["head"]

    body = Layer().rect(5, 15, 14, 23, "B").ellipse(16.5, 20.5, 5.5, 3.7, "B").rect(8, 15, 15, 19, "B")
    chest = [(16, c) for c in (8, 9, 10)] + [(r, c) for r in (17, 18, 19) for c in range(7, 12)] + [(20, c) for c in (8, 9, 10)]
    body.points(chest, "w")
    shade(body)
    if spec.get("patch"):
        body.recolor(lambda r, c, z: z in ("B", "s") and c >= 14 and 16 <= r <= 21, "q")
    else:
        stripes(body, [17, 19])

    hr, hc = head_origin(head, 15, 11)
    tail_fn = TAILS[spec["tail"]]
    acc = ACCESSORIES[spec.get("accessory")]
    layers = [tail_fn(22, 21, swish) if tail_fn else None, body, decorate_head(kind, head_layer(head, hr, hc)),
              acc(15, 11) if acc else None]

    marks = [(r, 9, "o") for r in (21, 22, 23)] + [(r, 13, "o") for r in (22, 23)]
    marks += [(23, c, "l") for c in (10, 11, 12, 15, 16, 17)]
    if raised:
        layers.append(Layer().rect(2, 14, 4, 17, "B").points([(14, 2), (14, 3), (14, 4)], "l"))
    else:
        marks += [(23, c, "l") for c in (6, 7, 8)]
    return compose(*layers, marks=marks), (hr, hc)


def imported(kind):
    """A sprite imported exactly (scripts/import_sprite.py), used as-is for every pose.

    It sits on the same ground line as the other pets. Its faces still change
    (blink, smile, sleep...) because the importer marks the eyes and mouth.
    """
    rows = (Path(__file__).resolve().parent / KINDS[kind]["imported"]).read_text().split()
    h, w = len(rows), len(rows[0])
    top, left = 25 - h, (W - w) // 2
    assert top >= 0 and left >= 0, f"{kind} is bigger than {W}x{H}"
    grid = [["." for _ in range(W)] for _ in range(H)]
    for r, row in enumerate(rows):
        for c, z in enumerate(row):
            grid[top + r][left + c] = z
    return ["".join(row) for row in grid], (top, left)


def loaf(kind):
    spec = KINDS[kind]
    head = spec["head"]
    body = Layer().rect(4, 16, 27, 23, "B", cut=(2, 1))
    body.recolor(lambda r, c, z: r >= 21, "w")  # white belly along the bottom, like the lying tabby
    shade(body)
    if spec.get("patch"):
        body.recolor(lambda r, c, z: z in ("B", "s") and 16 <= c <= 22 and r <= 19, "q")
    else:
        stripes(body, [17, 19], width=3)
    hr, hc = head_origin(head, 20, 9)
    tail_fn = TAILS[spec["tail"]]
    t = None
    if spec["tail"] in ("thin", "long"):
        t = Layer()
        path = [(17, 27), (16, 27), (16, 28), (15, 28), (14, 28), (14, 29), (13, 29), (12, 29), (11, 29), (11, 28)]
        for i, (r, c) in enumerate(path):
            t.set(r, c, "T" if i >= 8 else ("y" if i % 2 else "t"))
    elif tail_fn:
        t = tail_fn(17, 26)
    # Only collars fit when lying down; a bandana would hang below the body.
    acc = collar if spec.get("accessory") == "collar" else None
    layers = [t, body, decorate_head(kind, head_layer(head, hr, hc)), acc(20, 9) if acc else None]
    marks = [(23, c, "l") for c in (4, 5, 6, 8, 9, 10)] + [(23, 7, "o")]
    return compose(*layers, marks=marks), (hr, hc)


def curl(kind):
    """Curled up asleep: a round body, head resting low, tail wrapped across the front."""
    spec = KINDS[kind]
    head = spec["head"]
    body = Layer().ellipse(17.5, 18, 10.5, 5.4, "B")
    shade(body)
    if spec.get("patch"):
        body.recolor(lambda r, c, z: z in ("B", "s") and c >= 18 and r <= 18, "q")
    else:
        stripes(body, [14, 16, 18, 20], width=3)
    hr, hc = head_origin(head, 20, 11)
    t = None
    if spec["tail"] in ("thin", "long", "plume", "flag"):
        thick = (21, 22, 23) if spec["tail"] == "plume" else (22, 23)
        t = Layer().points([(r, c) for c in range(9, 27) for r in thick], "t")
        t.recolor(lambda r, c, z: c <= 10, "T")
        if spec["tail"] == "plume":
            t.recolor(lambda r, c, z: c % 3 == 0 and c > 10, "y")
    return compose(body, decorate_head(kind, head_layer(head, hr, hc)), t), (hr, hc)


def build(kind):
    if KINDS[kind].get("imported"):
        exact = imported(kind)
        return {pose: exact for pose in ("sit", "swish", "wave", "loaf", "curl")}
    return {
        "sit": sit(kind),
        "swish": sit(kind, swish=True),
        "wave": sit(kind, raised=True),
        "loaf": loaf(kind),
        "curl": curl(kind),
    }


POSES = {kind: build(kind) for kind in KINDS}
for _kind, _poses in POSES.items():
    for _pose, (_rows, _) in _poses.items():
        assert len(_rows) == H and all(len(r) == W for r in _rows), (_kind, _pose)


# ---- Costumes, drawn relative to the cat head. Origin is 4 rows up and 2 cols left
# of the head's top-left cell. " " keeps the cat, "_" clears, other letters paint. ----

COSTUME_ORIGIN = (-4, -2)

SHARK_HOOD = [
    "         oo       ",
    "        oDDo      ",
    "   oooooDDDDooo   ",
    "  oSSSSSSSSSSSSo  ",
    " oSSSSSSSSSSSSSSo ",
    " oSSZSSSSSSSSZSSo ",
    " oSSSSSSSSSSSSSSo ",
    " oSSWSWSWSWSWSSSo ",
    " oSS          SSo ",
    " oS            So ",
    " oS            So ",
    " oS            So ",
    " oSS          SSo ",
    "  oSS        SSo  ",
]
RED_PANDA_HOOD = [
    "                  ",
    "                  ",
    "  oo          oo  ",
    " oFFo        oFFo ",
    " oKKHooooooooHKKo ",
    " oHHHHHHHHHHHHHHo ",
    " oHHHHHHHHHHHHHHo ",
    " oHYYYYYYYYYYYYHo ",
    " oH  W      W  Ho ",
    " oH            Ho ",
    " oH            Ho ",
    " oH            Ho ",
    " oHH          HHo ",
    "  oHH        HHo  ",
]
TOWEL = [
    "                  ",
    "     oooooooo     ",
    "    oWWWWWWWWo    ",
    "    oWWWWWWWWo    ",
    "    oGGGGGGGGo    ",
    "     oooooooo     ",
]
for _name, _rows in {"shark": SHARK_HOOD, "panda": RED_PANDA_HOOD, "towel": TOWEL}.items():
    assert all(len(r) == 18 for r in _rows), (_name, [len(r) for r in _rows])


def hot_spring():
    """A pool of water across the bottom of the sprite, with rocks and a leafy sprig."""
    rows = [[" "] * W for _ in range(H)]
    top = 18
    for r in range(top, H):
        for c in range(W):
            edge = r == top or r == H - 1 or c in (0, W - 1)
            rows[r][c] = "o" if edge else "A"
    rows[top][0] = rows[top][W - 1] = "_"
    rows[H - 1][0] = rows[H - 1][W - 1] = "_"
    for r, c in [(19, 3), (19, 17), (20, 9), (20, 25), (21, 14), (22, 5), (22, 21)]:
        rows[r][c] = "S"
    for r in range(22, H - 1):
        for c in range(1, 4 + (r - 22)):
            rows[r][c] = "r"
        for c in range(W - 5 - (r - 22), W - 1):
            rows[r][c] = "R"
    for r, c in [(13, 27), (14, 26), (14, 28), (15, 27), (16, 27), (17, 27)]:
        rows[r][c] = "g"
    for r, c in [(12, 27), (13, 26), (13, 28), (14, 25), (14, 29), (15, 26), (15, 28), (16, 26), (16, 28)]:
        rows[r][c] = "o"
    return ["".join(r) for r in rows]


def main():
    out = Path(__file__).resolve().parent.parent / "src" / "cats" / "poses.ts"
    data = {
        "kinds": {
            kind: {pose: {"rows": rows, "head": list(head)} for pose, (rows, head) in poses.items()}
            for kind, poses in POSES.items()
        },
        "costumeOrigin": list(COSTUME_ORIGIN),
        "costumes": {"shark": SHARK_HOOD, "panda": RED_PANDA_HOOD, "towel": TOWEL},
        "hotSpring": hot_spring(),
    }
    out.write_text(
        "// Generated by scripts/cat_poses.py. Edit that file, not this one.\n"
        f"export const WIDTH = {W};\nexport const HEIGHT = {H};\n"
        f"export const POSE_DATA = {json.dumps(data, separators=(',', ':'))} as const;\n"
    )
    print(f"wrote {out}")
    if len(sys.argv) > 1:
        preview(Path(sys.argv[1]))


def preview(path: Path):
    """One row per kind, one column per pose, in a neutral orange palette."""
    from PIL import Image

    colors = {
        "o": (74, 44, 32), "h": (242, 180, 110), "e": (200, 130, 70), "p": (242, 167, 167), "x": (212, 120, 50),
        "E": (45, 31, 26), "k": (246, 169, 166), "M": (201, 110, 110), "N": (60, 40, 35), "m": (255, 240, 220),
        "B": (242, 180, 110), "s": (222, 150, 80), "y": (212, 120, 50), "q": (170, 110, 70), "w": (255, 240, 220),
        "l": (255, 248, 238), "t": (242, 180, 110), "T": (255, 250, 245), "C": (90, 170, 90), "G": (240, 200, 70),
    }
    scale = 8
    kinds = list(POSES)
    poses = list(POSES[kinds[0]])
    img = Image.new("RGB", (W * scale * len(poses), H * scale * len(kinds)), (250, 247, 242))
    for ki, kind in enumerate(kinds):
        for pi, pose in enumerate(poses):
            for r, row in enumerate(POSES[kind][pose][0]):
                for c, z in enumerate(row):
                    if z != ".":
                        x0, y0 = pi * W * scale + c * scale, ki * H * scale + r * scale
                        img.paste(colors.get(z, (255, 0, 255)), (x0, y0, x0 + scale, y0 + scale))
    img.save(path)
    print(f"preview {path}")


if __name__ == "__main__":
    main()
