/**
 * A straight edge that lies on the screen, not on the page: it stays put while the page
 * moves under it. Position is its centre in screen px; `angle` is in radians, kept in
 * the half turn [0, π) since a ruler looks the same either way round.
 */
export interface Ruler {
  x: number;
  y: number;
  angle: number;
}

/** Half the ruler's width, in screen px. */
export const RULER_HALF = 38;
/** A touch this far inside either edge takes hold of the ruler itself. */
const GRIP_INSET = 10;
/** A stroke that starts this close outside (or just inside) an edge runs along it. */
const SNAP_REACH = 30;

export type RulerZone = 'body' | 'edge' | null;

/** Signed distance from the ruler's centre line: positive on one side, negative on the other. */
export function rulerOffset(r: Ruler, px: number, py: number): number {
  return -(px - r.x) * Math.sin(r.angle) + (py - r.y) * Math.cos(r.angle);
}

/** What a touch at this point means: move the ruler, draw along its edge, or neither. */
export function rulerZone(r: Ruler, px: number, py: number): RulerZone {
  const d = Math.abs(rulerOffset(r, px, py));
  if (d <= RULER_HALF - GRIP_INSET) return 'body';
  if (d <= RULER_HALF + SNAP_REACH) return 'edge';
  return null;
}

/** Which edge a point is nearer to. */
export function rulerSide(r: Ruler, px: number, py: number): 1 | -1 {
  return rulerOffset(r, px, py) >= 0 ? 1 : -1;
}

/** The nearest point on the given edge. */
export function snapToEdge(r: Ruler, side: 1 | -1, px: number, py: number): { x: number; y: number } {
  const cos = Math.cos(r.angle);
  const sin = Math.sin(r.angle);
  const along = (px - r.x) * cos + (py - r.y) * sin;
  const across = side * RULER_HALF;
  return { x: r.x + along * cos - across * sin, y: r.y + along * sin + across * cos };
}

/** Fold any angle into [0, π). */
export function normaliseAngle(angle: number): number {
  const a = angle % Math.PI;
  return a < 0 ? a + Math.PI : a;
}

/** Turn the ruler about a pivot, as two fingers twisting it would. */
export function turnRuler(r: Ruler, pivotX: number, pivotY: number, by: number): Ruler {
  const cos = Math.cos(by);
  const sin = Math.sin(by);
  const dx = r.x - pivotX;
  const dy = r.y - pivotY;
  return {
    x: pivotX + dx * cos - dy * sin,
    y: pivotY + dx * sin + dy * cos,
    angle: normaliseAngle(r.angle + by),
  };
}

/** Settle on a multiple of 45° when within a few degrees of one. */
export function settleAngle(angle: number, within = (3 * Math.PI) / 180): number {
  const step = Math.PI / 4;
  const nearest = Math.round(angle / step) * step;
  return normaliseAngle(Math.abs(angle - nearest) <= within ? nearest : angle);
}

/** The angle as people read it: whole degrees, 0 to 179. */
export function rulerDegrees(angle: number): number {
  return Math.round((normaliseAngle(angle) * 180) / Math.PI) % 180;
}
