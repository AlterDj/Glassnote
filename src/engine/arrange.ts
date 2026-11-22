/** Arranging things on the page: their stacking order, alignment, even spacing and tidying up. */
import type { Bounds } from './types';

/**
 * The stacking order after moving the chosen ids one step towards the front (1) or the
 * back (-1). Each run of chosen things hops over the one unchosen thing next to it, so
 * they keep their order among themselves. Things already at the very front (or back) stay.
 */
export function stepOrder(order: readonly string[], chosen: ReadonlySet<string>, dir: 1 | -1): string[] {
  if (dir === -1) return stepOrder([...order].reverse(), chosen, 1).reverse();
  const out = order.slice();
  for (let i = out.length - 2; i >= 0; i--) {
    if (!chosen.has(out[i]) || chosen.has(out[i + 1])) continue;
    let start = i;
    while (start > 0 && chosen.has(out[start - 1])) start--;
    const run = out.slice(start, i + 1);
    out.splice(start, run.length + 1, out[i + 1], ...run);
    i = start;
  }
  return out;
}

/** Where things line up: their left edges, centres across, right edges, tops, middles or bottoms. */
export type AlignHow = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export interface Move {
  dx: number;
  dy: number;
}

/** How far each box moves to line up with the others (or within `within`, when given). */
export function alignMoves(boxes: readonly Bounds[], how: AlignHow, within?: Bounds): Move[] {
  if (boxes.length === 0) return [];
  const all: Bounds = within ?? {
    minX: Math.min(...boxes.map((b) => b.minX)),
    minY: Math.min(...boxes.map((b) => b.minY)),
    maxX: Math.max(...boxes.map((b) => b.maxX)),
    maxY: Math.max(...boxes.map((b) => b.maxY)),
  };
  return boxes.map((b) => {
    switch (how) {
      case 'left':
        return { dx: all.minX - b.minX, dy: 0 };
      case 'right':
        return { dx: all.maxX - b.maxX, dy: 0 };
      case 'centerX':
        return { dx: (all.minX + all.maxX) / 2 - (b.minX + b.maxX) / 2, dy: 0 };
      case 'top':
        return { dx: 0, dy: all.minY - b.minY };
      case 'bottom':
        return { dx: 0, dy: all.maxY - b.maxY };
      case 'centerY':
        return { dx: 0, dy: (all.minY + all.maxY) / 2 - (b.minY + b.maxY) / 2 };
    }
  });
}

/**
 * Even gaps across (x) or down (y): the first and last stay, and those between move so
 * every gap is the same. Needs three or more.
 */
export function distributeMoves(boxes: readonly Bounds[], axis: 'x' | 'y'): Move[] {
  const moves: Move[] = boxes.map(() => ({ dx: 0, dy: 0 }));
  if (boxes.length < 3) return moves;
  const lo = (b: Bounds) => (axis === 'x' ? b.minX : b.minY);
  const size = (b: Bounds) => (axis === 'x' ? b.maxX - b.minX : b.maxY - b.minY);
  const order = boxes.map((_, i) => i).sort((a, b) => lo(boxes[a]) - lo(boxes[b]) || a - b);
  const first = boxes[order[0]];
  const last = boxes[order[order.length - 1]];
  const span = lo(last) + size(last) - lo(first);
  const filled = order.reduce((n, i) => n + size(boxes[i]), 0);
  const gap = (span - filled) / (order.length - 1);
  let at = lo(first);
  for (const i of order) {
    const d = at - lo(boxes[i]);
    moves[i] = axis === 'x' ? { dx: d, dy: 0 } : { dx: 0, dy: d };
    at += size(boxes[i]) + gap;
  }
  return moves;
}

/**
 * Tidy up: an even grid, in reading order (top to bottom, then left to right), starting
 * where the top-left one is. As many columns as make it roughly square.
 */
export function tidyMoves(boxes: readonly Bounds[], gap: number): Move[] {
  if (boxes.length < 2) return boxes.map(() => ({ dx: 0, dy: 0 }));
  const cols = Math.ceil(Math.sqrt(boxes.length));
  const cellW = Math.max(...boxes.map((b) => b.maxX - b.minX));
  const cellH = Math.max(...boxes.map((b) => b.maxY - b.minY));
  const rowOf = (b: Bounds) => Math.round(b.minY / (cellH || 1));
  const order = boxes
    .map((_, i) => i)
    .sort((a, b) => rowOf(boxes[a]) - rowOf(boxes[b]) || boxes[a].minX - boxes[b].minX);
  const x0 = Math.min(...boxes.map((b) => b.minX));
  const y0 = Math.min(...boxes.map((b) => b.minY));
  const moves: Move[] = boxes.map(() => ({ dx: 0, dy: 0 }));
  order.forEach((i, k) => {
    const b = boxes[i];
    const x = x0 + (k % cols) * (cellW + gap);
    const y = y0 + Math.floor(k / cols) * (cellH + gap);
    moves[i] = { dx: x - b.minX, dy: y - b.minY };
  });
  return moves;
}
