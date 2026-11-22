/**
 * Snapping while moving and resizing: edges and middles line up with other things (and
 * with a page's edges, margin and middle) when they come close, and a guide shows it.
 */

import type { Bounds } from './types';

/** A line something can snap to, and how far along it the thing it belongs to reaches. */
export interface SnapLine {
  at: number;
  lo: number;
  hi: number;
}

export interface SnapTargets {
  /** Vertical lines (x positions). */
  xs: SnapLine[];
  /** Horizontal lines (y positions). */
  ys: SnapLine[];
}

/** A guide to draw: along x = at (vertical) or y = at, from `from` to `to`. */
export interface Guide {
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
}

/** The edges and middles of other things, as lines to snap to. */
export function snapTargets(others: readonly Bounds[], extra: SnapTargets = { xs: [], ys: [] }): SnapTargets {
  const xs = [...extra.xs];
  const ys = [...extra.ys];
  for (const b of others) {
    for (const x of [b.minX, (b.minX + b.maxX) / 2, b.maxX]) xs.push({ at: x, lo: b.minY, hi: b.maxY });
    for (const y of [b.minY, (b.minY + b.maxY) / 2, b.maxY]) ys.push({ at: y, lo: b.minX, hi: b.maxX });
  }
  return { xs, ys };
}

function nearest(values: number[], lines: SnapLine[], tol: number): { d: number; line: SnapLine; from: number } | null {
  let best: { d: number; line: SnapLine; from: number } | null = null;
  for (const v of values) {
    for (const line of lines) {
      const d = line.at - v;
      if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, line, from: v };
    }
  }
  return best;
}

/** How far a moving box shifts to snap (within `tol`), and the guides that show where. */
export function snapBox(box: Bounds, targets: SnapTargets, tol: number): { dx: number; dy: number; guides: Guide[] } {
  const sx = nearest([box.minX, (box.minX + box.maxX) / 2, box.maxX], targets.xs, tol);
  const sy = nearest([box.minY, (box.minY + box.maxY) / 2, box.maxY], targets.ys, tol);
  const dx = sx?.d ?? 0;
  const dy = sy?.d ?? 0;
  const guides: Guide[] = [];
  if (sx)
    guides.push({
      axis: 'x',
      at: sx.line.at,
      from: Math.min(sx.line.lo, box.minY + dy),
      to: Math.max(sx.line.hi, box.maxY + dy),
    });
  if (sy)
    guides.push({
      axis: 'y',
      at: sy.line.at,
      from: Math.min(sy.line.lo, box.minX + dx),
      to: Math.max(sy.line.hi, box.maxX + dx),
    });
  return { dx, dy, guides };
}

/** A dragged point (a handle) snapped across, down, or both. */
export function snapPoint(
  x: number,
  y: number,
  targets: SnapTargets,
  tol: number,
  axes: { x: boolean; y: boolean },
): { x: number; y: number; guides: Guide[] } {
  const sx = axes.x ? nearest([x], targets.xs, tol) : null;
  const sy = axes.y ? nearest([y], targets.ys, tol) : null;
  const guides: Guide[] = [];
  const nx = x + (sx?.d ?? 0);
  const ny = y + (sy?.d ?? 0);
  if (sx) guides.push({ axis: 'x', at: sx.line.at, from: Math.min(sx.line.lo, ny), to: Math.max(sx.line.hi, ny) });
  if (sy) guides.push({ axis: 'y', at: sy.line.at, from: Math.min(sy.line.lo, nx), to: Math.max(sy.line.hi, nx) });
  return { x: nx, y: ny, guides };
}
