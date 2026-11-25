import { routePoints } from './route';
import type { Bounds, Box, SceneElement } from './types';

const cache = new WeakMap<SceneElement, Bounds>();

/** The four corners of a box in world space: top-left, top-right, bottom-right, bottom-left. */
export function boxCorners(b: Box): [number, number][] {
  const cos = Math.cos(b.rotation);
  const sin = Math.sin(b.rotation);
  const hw = b.w / 2;
  const hh = b.h / 2;
  const at = (x: number, y: number): [number, number] => [b.cx + x * cos - y * sin, b.cy + x * sin + y * cos];
  return [at(-hw, -hh), at(hw, -hh), at(hw, hh), at(-hw, hh)];
}

/** A world point expressed in a box's own unrotated frame, relative to its centre. */
export function toLocal(b: Box, x: number, y: number): { x: number; y: number } {
  const cos = Math.cos(b.rotation);
  const sin = Math.sin(b.rotation);
  const dx = x - b.cx;
  const dy = y - b.cy;
  return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
}

function boundsOfPoints(corners: [number, number][], pad: number): Bounds {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of corners) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

/** Everything the element can paint, as an axis-aligned box. Used for culling and fitting. */
export function boundsOf(el: SceneElement): Bounds {
  let b = cache.get(el);
  if (b) return b;

  if (el.type === 'stroke') {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    const pts = el.points;
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i];
      const y = pts[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    // Pressure can widen the line to at most ~1.1× its nominal size on each side.
    const pad = el.size;
    b = { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
  } else if (el.type === 'shape' && el.route === 'elbow') {
    const p = routePoints(el);
    const pts: [number, number][] = [];
    for (let i = 0; i < p.length; i += 2) pts.push([p[i], p[i + 1]]);
    b = boundsOfPoints(pts, el.size * 3 + 6);
  } else {
    // Room for the outline, an arrow head, or a sticky note's shadow.
    const pad = el.type === 'shape' ? el.size * 3 + 6 : el.type === 'sticky' ? 14 : 0;
    b = boundsOfPoints(boxCorners(el), pad);
  }

  cache.set(el, b);
  return b;
}

export function intersects(a: Bounds, b: Bounds): boolean {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function unionBounds(elements: readonly SceneElement[]): Bounds | null {
  if (elements.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const el of elements) {
    const b = boundsOf(el);
    if (b.minX < minX) minX = b.minX;
    if (b.minY < minY) minY = b.minY;
    if (b.maxX > maxX) maxX = b.maxX;
    if (b.maxY > maxY) maxY = b.maxY;
  }
  return { minX, minY, maxX, maxY };
}

export function distPointSeg2(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + t * dx - px;
  const qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

/** Even-odd test of a point against a polygon given as flat [x, y, …]. */
export function pointInPolygon(x: number, y: number, poly: number[]): boolean {
  let inside = false;
  const n = poly.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i * 2];
    const yi = poly[i * 2 + 1];
    const xj = poly[j * 2];
    const yj = poly[j * 2 + 1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
