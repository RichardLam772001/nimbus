import type { Grid } from "../cats/sprites";

/** Draws a colour grid as crisp, flat pixels. Runs of one colour share a rect. */
export function Pixels({ grid, className, label }: { grid: Grid; className?: string; label?: string }) {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const runs: { x: number; y: number; w: number; fill: string }[] = [];
  grid.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const fill = row[x];
      let end = x + 1;
      while (end < row.length && row[end] === fill) end++;
      if (fill) runs.push({ x, y, w: end - x, fill });
      x = end;
    }
  });

  return (
    <svg
      className={className}
      viewBox={`0 0 ${width} ${height}`}
      shapeRendering="crispEdges"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {runs.map((r, i) => (
        // A hair of overlap hides seams between neighbouring rects when scaled.
        <rect key={i} x={r.x} y={r.y} width={r.w + 0.02} height={1.02} fill={r.fill} />
      ))}
    </svg>
  );
}
