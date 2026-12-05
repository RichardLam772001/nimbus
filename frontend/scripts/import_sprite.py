"""Import a pixel-art PNG (or a scaled-up screenshot of one) as an exact sprite.

    uv run --with pillow python scripts/import_sprite.py path/to/sprite.png scripts/sprites/mochi.txt

It finds the pixel grid (screenshots are often scaled by a non-whole factor),
reads one colour per cell, and writes the sprite as zone letters that
scripts/cat_poses.py understands:

  o  outline (dark cells touching the outside or forming lines)
  h  fill
  p  pink in the top third (inner ears)
  k  pink lower down (blush)
  E  dark cells inside the face that form a 1x2 eye, either side of the mouth
  M  a short horizontal dark run inside the face (mouth)
  .  outside

Check the printed result: the eye and mouth guesses are heuristics.
"""

import sys
from pathlib import Path


def mismatch(dark, w, h, p, ox, oy, stride=1):
    """Fraction of points near each cell's corners that differ from the cell's centre."""
    total = bad = 0
    for j in range(0, int((h - oy) / p), stride):
        for i in range(0, int((w - ox) / p), stride):
            cx, cy = ox + (i + 0.5) * p, oy + (j + 0.5) * p
            centre = dark[int(cy)][int(cx)]
            for dx, dy in ((-0.3, -0.3), (0.3, -0.3), (-0.3, 0.3), (0.3, 0.3)):
                x, y = int(cx + dx * p), int(cy + dy * p)
                if 0 <= x < w and 0 <= y < h:
                    total += 1
                    bad += dark[y][x] != centre
    return bad / max(total, 1)


def pitch_and_phase(edges):
    """Edges between cells sit at offset + k * size. Find the largest size they all agree on."""
    import cmath
    import math

    def concentration(p):
        z = sum(cmath.exp(2j * math.pi * e / p) for e in edges) / len(edges)
        return abs(z), z

    sizes = [x / 100 for x in range(300, 2000)]
    scores = {p: concentration(p) for p in sizes}
    top = max(r for r, _ in scores.values())
    # Whole fractions of the true size also fit, so take the largest size that fits well.
    p = max(q for q, (r, _) in scores.items() if r >= top * 0.95)
    _, z = scores[p]
    phase = (math.atan2(z.imag, z.real) / (2 * math.pi) * p) % p
    return p, phase


def fit_grid(dark, w, h):
    """Find the cell size and offset from where dark and light pixels meet."""
    xs = [x for y in range(h) for x in range(1, w) if dark[y][x] != dark[y][x - 1]]
    ys = [y for x in range(w) for y in range(1, h) if dark[y][x] != dark[y - 1][x]]
    px_, ox = pitch_and_phase(xs)
    py_, oy = pitch_and_phase(ys)
    p = (px_ + py_) / 2
    # Polish locally: a small error in the size drifts by a whole cell across a wide sprite.
    best = (mismatch(dark, w, h, p, ox, oy), p, ox, oy)
    for dp in range(-12, 13):
        q = p + dp / 100
        for dx in range(-8, 9):
            for dy in range(-8, 9):
                cand = (q, (ox + dx / 8) % q, (oy + dy / 8) % q)
                score = mismatch(dark, w, h, *cand, stride=1)
                if score < best[0]:
                    best = (score, *cand)
    return best


def main(src: str, dest: str):
    from PIL import Image

    im = Image.open(src).convert("RGB")
    w, h = im.size
    px = im.load()
    dark = [[sum(px[x, y]) < 384 for x in range(w)] for y in range(h)]
    score, p, ox, oy = fit_grid(dark, w, h)
    print(f"grid {p:.2f}px, offset ({ox}, {oy}), mismatch {score:.4f}")

    nx, ny = int((w - ox) / p), int((h - oy) / p)
    cells = []
    for j in range(ny):
        row = []
        for i in range(nx):
            # Average the middle of the cell so a blended edge pixel can't decide it.
            samples = [
                px[int(ox + (i + fx) * p), int(oy + (j + fy) * p)]
                for fx in (0.35, 0.5, 0.65)
                for fy in (0.35, 0.5, 0.65)
            ]
            r, g, b = (sum(c[k] for c in samples) / len(samples) for k in range(3))
            if r + g + b < 384:
                row.append("#")
            elif r > g + 15 and r > b + 15:
                row.append("pink")
            else:
                row.append("w")
        cells.append(row)

    # Everything light that's reachable from the border is outside the sprite.
    outside = set()
    stack = [(j, i) for j in range(ny) for i in (0, nx - 1)] + [(j, i) for i in range(nx) for j in (0, ny - 1)]
    while stack:
        j, i = stack.pop()
        if (j, i) in outside or not (0 <= j < ny and 0 <= i < nx) or cells[j][i] == "#":
            continue
        outside.add((j, i))
        stack += [(j + 1, i), (j - 1, i), (j, i + 1), (j, i - 1)]

    filled = [(j, i) for j in range(ny) for i in range(nx) if (j, i) not in outside]
    top = min(j for j, _ in filled)
    bottom = max(j for j, _ in filled)
    left = min(i for _, i in filled)
    right = max(i for _, i in filled)

    def is_dark(j, i):
        return 0 <= j < ny and 0 <= i < nx and cells[j][i] == "#"

    def touches_outside(j, i):
        return any((j + dj, i + di) in outside for dj, di in ((1, 0), (-1, 0), (0, 1), (0, -1)))

    out = []
    for j in range(top, bottom + 1):
        row = ""
        for i in range(left, right + 1):
            c = cells[j][i]
            if (j, i) in outside:
                row += "."
            elif c == "pink":
                row += "p" if j < top + (bottom - top) / 3 else "k"
            elif c == "#":
                inner = not touches_outside(j, i)
                vertical_pair = is_dark(j + 1, i) != is_dark(j - 1, i)
                lone = not is_dark(j, i - 1) and not is_dark(j, i + 1)
                if inner and vertical_pair and lone and j < top + (bottom - top) * 0.7:
                    row += "E"
                elif inner and j < top + (bottom - top) * 0.7 and (is_dark(j, i - 1) or is_dark(j, i + 1)) \
                        and not is_dark(j - 1, i) and not is_dark(j + 1, i):
                    row += "M"
                else:
                    row += "o"
            else:
                row += "h"
        out.append(row)

    # Eyes sit either side of the mouth: anything labelled E far from it is really a line.
    mouth = [i for row in out for i, z in enumerate(row) if z == "M"]
    if mouth:
        centre = sum(mouth) / len(mouth)
        width = max(mouth) - min(mouth) + 1
        out = ["".join("o" if z == "E" and abs(i - centre) > width + 3 else z for i, z in enumerate(row)) for row in out]

    Path(dest).parent.mkdir(parents=True, exist_ok=True)
    Path(dest).write_text("\n".join(out) + "\n")
    print(f"{len(out[0])} x {len(out)} -> {dest}")
    print("\n".join(out))


if __name__ == "__main__":
    main(*sys.argv[1:3])
