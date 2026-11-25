/**
 * Connector lines: a line or arrow whose ends are attached to things (shapes, notes, text
 * boxes, tables and pictures), each at the middle of one of the thing's four sides. When
 * the thing moves, turns or changes size, the end follows; when it goes, the end lets go
 * and stays where it was.
 */

import { boxBetween, endsOf, SIDE_VEC } from './route';
import type { Attach, SceneElement, ShapeElement, Side } from './types';

export const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

/** How far outside its side a connector's end stops, so an arrowhead does not overlap the outline. */
export const ATTACH_GAP = 6;

/** Things a connector can attach to: anything with a box, apart from lines, frames and ink. */
export function attachable(el: SceneElement): boolean {
  if (el.type === 'shape') return el.kind !== 'line' && el.kind !== 'arrow';
  return el.type === 'text' || el.type === 'sticky' || el.type === 'table' || el.type === 'image';
}

const isLine = (el: SceneElement): el is ShapeElement =>
  el.type === 'shape' && (el.kind === 'line' || el.kind === 'arrow');

/** A point in a box's own frame (its middle at 0), on the page. */
function toWorld(
  el: SceneElement & { cx: number; cy: number; rotation: number },
  x: number,
  y: number,
): [number, number] {
  const cos = Math.cos(el.rotation);
  const sin = Math.sin(el.rotation);
  return [el.cx + x * cos - y * sin, el.cy + x * sin + y * cos];
}

/**
 * Where a connector attached to a side ends, on the page, and which way it leaves: the
 * middle of the side (a triangle's top is its tip), a little out from it, the way the
 * side faces turned with the thing to the nearest axis.
 */
export function sidePoint(el: SceneElement, side: Side, gap = ATTACH_GAP): { x: number; y: number; exit: Side } {
  if (el.type === 'stroke') return { x: 0, y: 0, exit: side };
  const hw = el.w / 2;
  const hh = el.h / 2;
  let [lx, ly] = { top: [0, -hh], right: [hw, 0], bottom: [0, hh], left: [-hw, 0] }[side];
  if (el.type === 'shape' && el.kind === 'triangle') {
    const apex = (el.apex ?? 0.5) * el.w - hw;
    if (side === 'top') lx = apex;
    // Halfway down a slanted side.
    if (side === 'left') lx = (apex - hw) / 2;
    if (side === 'right') lx = (apex + hw) / 2;
  }
  const [nx, ny] = SIDE_VEC[side];
  const [x, y] = toWorld(el, lx + nx * gap, ly + ny * gap);
  // The side's facing on the page, to the nearest of up, right, down and left.
  const cos = Math.cos(el.rotation);
  const sin = Math.sin(el.rotation);
  const fx = nx * cos - ny * sin;
  const fy = nx * sin + ny * cos;
  const exit: Side = Math.abs(fx) >= Math.abs(fy) ? (fx >= 0 ? 'right' : 'left') : fy >= 0 ? 'bottom' : 'top';
  return { x, y, exit };
}

/** The side whose attaching point is nearest a point on the page. */
export function nearestSide(el: SceneElement, x: number, y: number): Side {
  let best: Side = 'top';
  let bestD = Infinity;
  for (const side of SIDES) {
    const p = sidePoint(el, side, 0);
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < bestD) {
      bestD = d;
      best = side;
    }
  }
  return best;
}

/**
 * What a connector's end would attach to at a point on the page: the topmost thing that
 * can take one whose box (grown by `reach`) holds the point, and its nearest side. Things
 * in `skip` (the connector itself, its other end's target if wanted) are passed over.
 */
export function attachAt(
  elements: readonly SceneElement[],
  x: number,
  y: number,
  reach: number,
  skip: ReadonlySet<string> = new Set(),
): { el: SceneElement; side: Side } | null {
  for (let i = elements.length - 1; i >= 0; i--) {
    const el = elements[i];
    if (skip.has(el.id) || el.locked || !attachable(el) || el.type === 'stroke') continue;
    const cos = Math.cos(-el.rotation);
    const sin = Math.sin(-el.rotation);
    const dx = x - el.cx;
    const dy = y - el.cy;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    if (Math.abs(lx) <= el.w / 2 + reach && Math.abs(ly) <= el.h / 2 + reach) {
      return { el, side: nearestSide(el, x, y) };
    }
  }
  return null;
}

/** An attachment to a side of something. */
export function attachTo(el: SceneElement, side: Side): Attach {
  return { id: el.id, side, exit: sidePoint(el, side).exit };
}

/**
 * A connector with its ends where its attachments now put them: following things that
 * moved, and letting go of things that are gone (the end staying where it was). The same
 * object back when nothing changed.
 */
export function followTargets(line: ShapeElement, lookup: (id: string) => SceneElement | undefined): ShapeElement {
  if (!line.start && !line.end) return line;
  let [ax, ay, bx, by] = endsOf(line);
  let start = line.start;
  let end = line.end;
  const place = (a: Attach | undefined): { x: number; y: number; at: Attach | undefined } | null => {
    if (!a) return null;
    const target = lookup(a.id);
    if (!target || !attachable(target)) return { x: NaN, y: NaN, at: undefined };
    const p = sidePoint(target, a.side);
    return { x: p.x, y: p.y, at: p.exit === a.exit ? a : { ...a, exit: p.exit } };
  };
  const s = place(start);
  if (s) {
    if (!s.at) start = undefined;
    else [ax, ay, start] = [s.x, s.y, s.at];
  }
  const e = place(end);
  if (e) {
    if (!e.at) end = undefined;
    else [bx, by, end] = [e.x, e.y, e.at];
  }
  const [ox0, oy0, ox1, oy1] = endsOf(line);
  const same =
    start === line.start &&
    end === line.end &&
    Math.abs(ax - ox0) < 1e-6 &&
    Math.abs(ay - oy0) < 1e-6 &&
    Math.abs(bx - ox1) < 1e-6 &&
    Math.abs(by - oy1) < 1e-6;
  if (same) return line;
  const next: ShapeElement = { ...line, ...boxBetween(ax, ay, bx, by) };
  if (start) next.start = start;
  else delete next.start;
  if (end) next.end = end;
  else delete next.end;
  return next;
}

/** The connectors attached to any of these things. */
export function connectorsOf(elements: readonly SceneElement[], ids: ReadonlySet<string>): ShapeElement[] {
  return elements.filter(
    (el): el is ShapeElement =>
      isLine(el) && ((!!el.start && ids.has(el.start.id)) || (!!el.end && ids.has(el.end.id))),
  );
}

/**
 * A connector whose end no longer sits where its attachment puts it (the line was moved,
 * turned or stretched on its own) lets go of that attachment. Ends attached to things in
 * `moved` are kept: they follow those things next.
 */
export function releaseStray(
  line: ShapeElement,
  lookup: (id: string) => SceneElement | undefined,
  moved: ReadonlySet<string>,
): ShapeElement {
  const [ax, ay, bx, by] = endsOf(line);
  const stray = (a: Attach | undefined, x: number, y: number) => {
    if (!a || moved.has(a.id)) return false;
    const target = lookup(a.id);
    if (!target) return true;
    const p = sidePoint(target, a.side);
    return Math.hypot(p.x - x, p.y - y) > 0.5;
  };
  const dropStart = stray(line.start, ax, ay);
  const dropEnd = stray(line.end, bx, by);
  if (!dropStart && !dropEnd) return line;
  const next = { ...line };
  if (dropStart) delete next.start;
  if (dropEnd) delete next.end;
  return next;
}

/** The side of a thing that faces a point: where a line towards that point would leave it. */
export function sideFacing(el: SceneElement, x: number, y: number): Side {
  if (el.type === 'stroke') return 'right';
  const cos = Math.cos(-el.rotation);
  const sin = Math.sin(-el.rotation);
  const dx = x - el.cx;
  const dy = y - el.cy;
  // In the thing's own frame, measured against its shape, so a wide box still faces up or down.
  const lx = (dx * cos - dy * sin) / Math.max(1, el.w);
  const ly = (dx * sin + dy * cos) / Math.max(1, el.h);
  if (Math.abs(lx) >= Math.abs(ly)) return lx >= 0 ? 'right' : 'left';
  return ly >= 0 ? 'bottom' : 'top';
}
