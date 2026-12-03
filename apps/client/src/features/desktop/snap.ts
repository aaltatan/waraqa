export type Rect = { x: number; y: number; width: number; height: number };

/** The candidate nearest to `from`, if it's within `gap`. */
function nearest(from: number, candidates: number[], gap: number): number {
  let best = from;

  let distance = gap + 1;

  for (const c of candidates) {
    const d = Math.abs(c - from);

    if (d < distance) {
      best = c;

      distance = d;
    }
  }

  return best;
}

const overlaps = (a0: number, a1: number, b0: number, b1: number, gap: number) => a0 < b1 + gap && b0 < a1 + gap;

/**
 * Where a note window dropped at `r` should go: onto the screen's edges (`area`) or against
 * another note's edges (`others`), when it's within `gap` pixels of one. Same units in, same out.
 */
export function snap(r: Rect, area: Rect, others: Rect[], gap: number): { x: number; y: number } {
  const xs = [area.x, area.x + area.width - r.width];

  const ys = [area.y, area.y + area.height - r.height];

  for (const o of others) {
    // Side by side: touch its left or right side, or line up with its left or right edge.
    if (overlaps(r.y, r.y + r.height, o.y, o.y + o.height, gap)) {
      xs.push(o.x + o.width, o.x - r.width, o.x, o.x + o.width - r.width);
    }

    if (overlaps(r.x, r.x + r.width, o.x, o.x + o.width, gap)) {
      ys.push(o.y + o.height, o.y - r.height, o.y, o.y + o.height - r.height);
    }
  }

  return { x: nearest(r.x, xs, gap), y: nearest(r.y, ys, gap) };
}
