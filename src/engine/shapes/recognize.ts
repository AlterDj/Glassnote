import type { Box, ShapeKind } from '../types';

/**
 * Hold-to-snap: work out which clean shape a hand-drawn stroke was meant to be.
 * Open strokes can only be straight lines; closed loops are told apart by how much
 * of their tightest bounding rectangle they fill (triangle ½, ellipse π/4, rectangle 1).
 */
export interface ShapeGuess extends Box {
  kind: Extract<ShapeKind, 'line' | 'rect' | 'ellipse' | 'triangle'>;
  apex?: number;
}

type Pt = [number, number];

const DEG = Math.PI / 180;

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/** Andrew's monotone chain; returns the hull counter-clockwise without repeating the first point. */
export function convexHull(points: Pt[]): Pt[] {
  const pts = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function polygonArea(poly: Pt[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** The smallest rectangle, at any angle, that contains the hull. One side always lies on a hull edge. */
function minAreaRect(hull: Pt[]): Box {
  let best: Box | null = null;
  let bestArea = Infinity;
  for (let i = 0; i < hull.length; i++) {
    const a = hull[i];
    const b = hull[(i + 1) % hull.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len === 0) continue;
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    let minU = Infinity;
    let maxU = -Infinity;
    let minV = Infinity;
    let maxV = -Infinity;
    for (const p of hull) {
      const u = p[0] * ux + p[1] * uy;
      const v = -p[0] * uy + p[1] * ux;
      if (u < minU) minU = u;
      if (u > maxU) maxU = u;
      if (v < minV) minV = v;
      if (v > maxV) maxV = v;
    }
    const w = maxU - minU;
    const h = maxV - minV;
    if (w * h < bestArea) {
      bestArea = w * h;
      const cu = (minU + maxU) / 2;
      const cv = (minV + maxV) / 2;
      best = {
        cx: cu * ux - cv * uy,
        cy: cu * uy + cv * ux,
        w,
        h,
        rotation: Math.atan2(uy, ux),
      };
    }
  }
  return best!;
}

/** Turn the box upright-ish: rotation ends within ±45°, and snaps to level when nearly so. */
function settle(box: Box, snapDeg = 10): Box {
  let { w, h, rotation } = box;
  while (rotation > Math.PI / 4) {
    rotation -= Math.PI / 2;
    [w, h] = [h, w];
  }
  while (rotation <= -Math.PI / 4) {
    rotation += Math.PI / 2;
    [w, h] = [h, w];
  }
  if (Math.abs(rotation) < snapDeg * DEG) rotation = 0;
  return { ...box, w, h, rotation };
}

/** The three hull corners that span the largest triangle. */
function largestTriangle(hull: Pt[]): [Pt, Pt, Pt] {
  // Hand-drawn hulls can have many vertices; thin them so the search stays cheap.
  const step = Math.max(1, Math.ceil(hull.length / 40));
  const pts = hull.filter((_, i) => i % step === 0);
  let best: [Pt, Pt, Pt] = [pts[0], pts[1], pts[2]];
  let bestArea = -1;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      for (let k = j + 1; k < pts.length; k++) {
        const area = Math.abs(cross(pts[i], pts[j], pts[k]));
        if (area > bestArea) {
          bestArea = area;
          best = [pts[i], pts[j], pts[k]];
        }
      }
    }
  }
  return best;
}

function triangleFrom(hull: Pt[]): ShapeGuess {
  const corners = largestTriangle(hull);
  // The base is whichever side is closest to level, which is how triangles are usually drawn.
  let baseIndex = 0;
  let flattest = Infinity;
  for (let i = 0; i < 3; i++) {
    const a = corners[i];
    const b = corners[(i + 1) % 3];
    const slope = Math.abs(Math.atan2(b[1] - a[1], b[0] - a[0]));
    const tilt = Math.min(slope, Math.PI - slope);
    if (tilt < flattest) {
      flattest = tilt;
      baseIndex = i;
    }
  }
  let a = corners[baseIndex];
  let b = corners[(baseIndex + 1) % 3];
  const c = corners[(baseIndex + 2) % 3];

  let rotation = Math.atan2(b[1] - a[1], b[0] - a[0]);
  // In the shape's own frame the top corner must sit above the base (negative local y).
  const side = (c[0] - a[0]) * -Math.sin(rotation) + (c[1] - a[1]) * Math.cos(rotation);
  if (side > 0) {
    [a, b] = [b, a];
    rotation += Math.PI;
  }
  const ux = Math.cos(rotation);
  const uy = Math.sin(rotation);
  const w = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const along = ((c[0] - a[0]) * ux + (c[1] - a[1]) * uy) / w;
  const h = Math.abs((c[0] - a[0]) * -uy + (c[1] - a[1]) * ux);

  let apex = Math.max(0, Math.min(1, along));
  if (Math.abs(apex - 0.5) < 0.12) apex = 0.5;

  // Centre of the box: halfway along the base, half the height up from it.
  let cx = a[0] + (ux * w) / 2 + (uy * h) / 2;
  let cy = a[1] + (uy * w) / 2 - (ux * h) / 2;

  rotation = Math.atan2(Math.sin(rotation), Math.cos(rotation));
  if (Math.abs(rotation) < 10 * DEG) {
    // Level the base without moving the middle of the triangle.
    rotation = 0;
    cx = (a[0] + b[0]) / 2;
    cy = (a[1] + b[1]) / 2 - h / 2;
  }
  return { kind: 'triangle', cx, cy, w, h, rotation, apex };
}

/** `points` is the stroke's flat [x, y, pressure, …] array. Returns null when nothing fits. */
export function recognizeShape(points: number[]): ShapeGuess | null {
  const pts: Pt[] = [];
  for (let i = 0; i < points.length; i += 3) pts.push([points[i], points[i + 1]]);
  if (pts.length < 2) return null;

  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  if (length < 1) return null;

  const first = pts[0];
  const last = pts[pts.length - 1];
  const chord = Math.hypot(last[0] - first[0], last[1] - first[1]);

  // Nearly as long as the gap between its ends: a straight line.
  if (chord / length > 0.9) {
    let rotation = Math.atan2(last[1] - first[1], last[0] - first[0]);
    const step = Math.PI / 4;
    const nearest = Math.round(rotation / step) * step;
    if (Math.abs(rotation - nearest) < 4 * DEG) rotation = nearest;
    return {
      kind: 'line',
      cx: (first[0] + last[0]) / 2,
      cy: (first[1] + last[1]) / 2,
      w: chord,
      h: 0,
      rotation,
    };
  }

  // Anything else has to come back round to where it started.
  if (chord > length * 0.2 || pts.length < 8) return null;

  const hull = convexHull(pts);
  if (hull.length < 3) return null;
  const hullArea = polygonArea(hull);
  const rect = minAreaRect(hull);
  if (rect.w < 4 || rect.h < 4) return null;
  const fill = hullArea / (rect.w * rect.h);

  if (fill < 0.66) return triangleFrom(hull);

  if (fill < 0.88) {
    const box = settle(rect);
    const aspect = box.w / box.h;
    if (aspect > 0.85 && aspect < 1.18) {
      // Close enough to round: make it a true circle.
      const d = (box.w + box.h) / 2;
      return { kind: 'ellipse', cx: box.cx, cy: box.cy, w: d, h: d, rotation: 0 };
    }
    return { kind: 'ellipse', ...box };
  }

  const box = settle(rect);
  const aspect = box.w / box.h;
  if (aspect > 0.92 && aspect < 1.09) {
    const side = (box.w + box.h) / 2;
    return { kind: 'rect', ...box, w: side, h: side };
  }
  return { kind: 'rect', ...box };
}
