import { newId, type StrokeElement } from '../types';

function distPointSeg2(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx - px;
  const qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

const cross = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) =>
  (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);

/** Squared distance between segments a–b and c–d (0 when they cross). */
function segSegDist2(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number,
): number {
  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);
  if (d1 * d2 < 0 && d3 * d4 < 0) return 0;
  return Math.min(
    distPointSeg2(ax, ay, cx, cy, dx, dy),
    distPointSeg2(bx, by, cx, cy, dx, dy),
    distPointSeg2(cx, cy, ax, ay, bx, by),
    distPointSeg2(dx, dy, ax, ay, bx, by),
  );
}

/**
 * Whole-stroke eraser: does the eraser, swept from a to b with radius r, touch the
 * stroke's ink? Tests against the stroke's segments, not just its points, so strokes
 * drawn zoomed far out (sparse points) are still caught.
 */
export function strokeHit(
  el: StrokeElement,
  ax: number, ay: number, bx: number, by: number,
  r: number,
): boolean {
  const reach = r + el.size / 2;
  const reach2 = reach * reach;
  const p = el.points;
  if (p.length === 3) return distPointSeg2(p[0], p[1], ax, ay, bx, by) <= reach2;
  for (let i = 0; i + 5 < p.length; i += 3) {
    if (segSegDist2(ax, ay, bx, by, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach2) return true;
  }
  return false;
}

/** Where segment a–b crosses the circle, as fractions along the segment, ascending. */
function circleCrossings(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, r: number,
): number[] {
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - cx;
  const fy = ay - cy;
  const a = dx * dx + dy * dy;
  if (a === 0) return [];
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * a * c;
  if (disc <= 0) return [];
  const root = Math.sqrt(disc);
  const out: number[] = [];
  for (const t of [(-b - root) / (2 * a), (-b + root) / (2 * a)]) {
    if (t > 0 && t < 1) out.push(t);
  }
  return out;
}

/**
 * Precise eraser: remove the part of a stroke inside the circle and return what is
 * left as separate strokes, cut exactly at the circle's edge. Returns null when the
 * circle does not touch the stroke, and [] when nothing is left.
 */
export function erasePartial(
  el: StrokeElement,
  cx: number,
  cy: number,
  r: number,
): StrokeElement[] | null {
  const p = el.points;
  const n = p.length / 3;
  const r2 = r * r;
  const inside = (i: number) => {
    const dx = p[i * 3] - cx;
    const dy = p[i * 3 + 1] - cy;
    return dx * dx + dy * dy < r2;
  };

  if (n === 1) return inside(0) ? [] : null;

  const runs: number[][] = [];
  let run: number[] = [];
  let changed = false;

  const closeRun = () => {
    if (run.length >= 6) runs.push(run);
    run = [];
  };
  // New end points are stored at the same precision as drawn ones.
  const lerp = (a: number, b: number, t: number, k: number) => Math.round((a + (b - a) * t) * k) / k;
  const pointAt = (i: number, t: number) => [
    lerp(p[i * 3], p[i * 3 + 3], t, 100),
    lerp(p[i * 3 + 1], p[i * 3 + 4], t, 100),
    lerp(p[i * 3 + 2], p[i * 3 + 5], t, 1000),
  ];

  for (let i = 0; i < n; i++) {
    const here = inside(i);
    if (here) changed = true;
    else run.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
    if (i === n - 1) break;

    const next = inside(i + 1);
    if (here && next) continue;

    const ts = circleCrossings(p[i * 3], p[i * 3 + 1], p[i * 3 + 3], p[i * 3 + 4], cx, cy, r);
    if (!here && next) {
      if (ts.length > 0) run.push(...pointAt(i, ts[0]));
      closeRun();
    } else if (here && !next) {
      if (ts.length > 0) run.push(...pointAt(i, ts[ts.length - 1]));
    } else if (ts.length === 2) {
      // Both ends are outside but the line between them passes through the eraser.
      changed = true;
      run.push(...pointAt(i, ts[0]));
      closeRun();
      run.push(...pointAt(i, ts[1]));
    }
  }
  closeRun();

  if (!changed) return null;
  return runs.map((points) => ({ ...el, id: newId(), points }));
}
