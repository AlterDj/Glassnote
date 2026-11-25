/**
 * The path a line or arrow takes: straight from end to end, or right-angled ("elbow"),
 * leaving each end along an axis. Only the two ends are stored (the line's box); the
 * bends follow from them and from which way each end leaves, so nothing else is kept.
 */

import type { Box, ShapeElement, Side } from './types';

/** Which way each side faces, on the page. */
export const SIDE_VEC: Record<Side, [number, number]> = {
  top: [0, -1],
  right: [1, 0],
  bottom: [0, 1],
  left: [-1, 0],
};

/** How far an elbow runs straight out of an end before it may turn. */
export const ELBOW_STUB = 22;

/** The two ends of a line's box. */
export function endsOf(b: Box): [number, number, number, number] {
  const dx = (Math.cos(b.rotation) * b.w) / 2;
  const dy = (Math.sin(b.rotation) * b.w) / 2;
  return [b.cx - dx, b.cy - dy, b.cx + dx, b.cy + dy];
}

/** The box of a line between two ends (its height kept). */
export function boxBetween(ax: number, ay: number, bx: number, by: number): Pick<Box, 'cx' | 'cy' | 'w' | 'rotation'> {
  return {
    cx: (ax + bx) / 2,
    cy: (ay + by) / 2,
    w: Math.hypot(bx - ax, by - ay),
    rotation: Math.atan2(by - ay, bx - ax),
  };
}

/** The axis direction nearest to a vector. */
export function sideOf(dx: number, dy: number): Side {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

/**
 * A right-angled path from one end to the other: out of the first end along `exit0`, into
 * the second against `exit1` (each is the way the line leaves its end, away from what it
 * is attached to). The shortest of the L, Z and U shapes that leaves both ends the right
 * way. Flat [x, y, …], with no repeated or straight-through points.
 */
export function elbowRoute(ax: number, ay: number, exit0: Side, bx: number, by: number, exit1: Side): number[] {
  const [u0x, u0y] = SIDE_VEC[exit0];
  const [u1x, u1y] = SIDE_VEC[exit1];
  const across0 = u0x !== 0;
  const across1 = u1x !== 0;
  // Whether a point lies ahead of an end, the way it leaves (or level with it).
  const ahead = (x: number, y: number, ex: number, ey: number, ux: number, uy: number) =>
    (x - ex) * ux + (y - ey) * uy >= -0.5;
  let pts: number[];
  if (across0 !== across1) {
    // One leaves across, the other up or down: an L, turning where their lines meet.
    const cx = across0 ? bx : ax;
    const cy = across0 ? ay : by;
    if (ahead(cx, cy, ax, ay, u0x, u0y) && ahead(cx, cy, bx, by, u1x, u1y)) pts = [ax, ay, cx, cy, bx, by];
    else {
      // Out of each end a little, then across between them.
      const sx = ax + u0x * ELBOW_STUB;
      const sy = ay + u0y * ELBOW_STUB;
      const ex = bx + u1x * ELBOW_STUB;
      const ey = by + u1y * ELBOW_STUB;
      pts = across0 ? [ax, ay, sx, sy, sx, ey, ex, ey, bx, by] : [ax, ay, sx, sy, ex, sy, ex, ey, bx, by];
    }
  } else if (across0) {
    // Both leave across: a Z through the middle, or a U round when they face away.
    const mx = (ax + bx) / 2;
    if (ahead(mx, ay, ax, ay, u0x, u0y) && ahead(mx, by, bx, by, u1x, u1y) && u0x !== u1x) {
      pts = [ax, ay, mx, ay, mx, by, bx, by];
    } else {
      const reach = u0x > 0 ? Math.max(ax, bx) + ELBOW_STUB : Math.min(ax, bx) - ELBOW_STUB;
      if (u0x === u1x) pts = [ax, ay, reach, ay, reach, by, bx, by];
      else {
        const my = (ay + by) / 2;
        const sx = ax + u0x * ELBOW_STUB;
        const ex = bx + u1x * ELBOW_STUB;
        pts = [ax, ay, sx, ay, sx, my, ex, my, ex, by, bx, by];
      }
    }
  } else {
    // Both leave up or down: the same turned a quarter.
    const my = (ay + by) / 2;
    if (ahead(ax, my, ax, ay, u0x, u0y) && ahead(bx, my, bx, by, u1x, u1y) && u0y !== u1y) {
      pts = [ax, ay, ax, my, bx, my, bx, by];
    } else {
      const reach = u0y > 0 ? Math.max(ay, by) + ELBOW_STUB : Math.min(ay, by) - ELBOW_STUB;
      if (u0y === u1y) pts = [ax, ay, ax, reach, bx, reach, bx, by];
      else {
        const mx = (ax + bx) / 2;
        const sy = ay + u0y * ELBOW_STUB;
        const ey = by + u1y * ELBOW_STUB;
        pts = [ax, ay, ax, sy, mx, sy, mx, ey, bx, ey, bx, by];
      }
    }
  }
  return tidy(pts);
}

/** Drop repeated points, and points a straight run passes through. */
function tidy(pts: number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i];
    const y = pts[i + 1];
    const n = out.length;
    if (n >= 2 && Math.abs(out[n - 2] - x) < 0.01 && Math.abs(out[n - 1] - y) < 0.01) continue;
    if (n >= 4) {
      const px = out[n - 4];
      const py = out[n - 3];
      const qx = out[n - 2];
      const qy = out[n - 1];
      // q lies on a straight run from p to this point: it is not a bend.
      if (
        (Math.abs(px - qx) < 0.01 && Math.abs(qx - x) < 0.01) ||
        (Math.abs(py - qy) < 0.01 && Math.abs(qy - y) < 0.01)
      ) {
        out[n - 2] = x;
        out[n - 1] = y;
        continue;
      }
    }
    out.push(x, y);
  }
  return out;
}

/** Which way a line leaves each end: as attached, or else along the main axis towards the other end. */
export function exitsOf(
  el: Pick<ShapeElement, 'start' | 'end'>,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): [Side, Side] {
  return [el.start?.exit ?? sideOf(bx - ax, by - ay), el.end?.exit ?? sideOf(ax - bx, ay - by)];
}

/** The path of a line or arrow on the page: flat [x, y, …] from its start to its end. */
export function routePoints(
  el: Pick<ShapeElement, 'cx' | 'cy' | 'w' | 'h' | 'rotation' | 'route' | 'start' | 'end'>,
): number[] {
  const [ax, ay, bx, by] = endsOf(el);
  if (el.route !== 'elbow') return [ax, ay, bx, by];
  const [e0, e1] = exitsOf(el, ax, ay, bx, by);
  return elbowRoute(ax, ay, e0, bx, by, e1);
}

/** The path in the line's own frame (its middle at 0, its start to the left), as it is painted. */
export function routeLocal(
  el: Pick<ShapeElement, 'cx' | 'cy' | 'w' | 'h' | 'rotation' | 'route' | 'start' | 'end'>,
): number[] {
  if (el.route !== 'elbow') return [-el.w / 2, 0, el.w / 2, 0];
  const world = routePoints(el);
  const cos = Math.cos(-el.rotation);
  const sin = Math.sin(-el.rotation);
  const out: number[] = [];
  for (let i = 0; i < world.length; i += 2) {
    const dx = world[i] - el.cx;
    const dy = world[i + 1] - el.cy;
    out.push(dx * cos - dy * sin, dx * sin + dy * cos);
  }
  return out;
}
