import { routePoints } from './route';
import { boundsOf, boxCorners, distPointSeg2, pointInPolygon, toLocal } from './geometry';
import type { Box, SceneElement } from './types';
import { STICKY_SIZE } from './text';

/**
 * Move, uniformly scale and rotate about a pivot. Every element type can follow this
 * exactly (circles stay circles, text stays text), which is why selections resize
 * proportionally rather than stretching.
 */
export interface Similarity {
  /** Pivot for scale and rotation. */
  ox: number;
  oy: number;
  scale: number;
  rotation: number;
  /** Translation applied afterwards. */
  dx: number;
  dy: number;
}

export const IDENTITY: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: 0, dy: 0 };

export function applyToPoint(t: Similarity, x: number, y: number): [number, number] {
  const cos = Math.cos(t.rotation) * t.scale;
  const sin = Math.sin(t.rotation) * t.scale;
  const px = x - t.ox;
  const py = y - t.oy;
  return [t.ox + px * cos - py * sin + t.dx, t.oy + px * sin + py * cos + t.dy];
}

export function transformBox<T extends Box>(b: T, t: Similarity): T {
  const [cx, cy] = applyToPoint(t, b.cx, b.cy);
  return { ...b, cx, cy, w: b.w * t.scale, h: b.h * t.scale, rotation: b.rotation + t.rotation };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** A transformed copy; the original is left untouched so undo can put it back. */
export function transformElement(el: SceneElement, t: Similarity): SceneElement {
  switch (el.type) {
    case 'stroke': {
      const src = el.points;
      const points = new Array<number>(src.length);
      for (let i = 0; i < src.length; i += 3) {
        const [x, y] = applyToPoint(t, src[i], src[i + 1]);
        points[i] = round2(x);
        points[i + 1] = round2(y);
        points[i + 2] = src[i + 2];
      }
      return { ...el, points, size: el.size * t.scale };
    }
    case 'shape':
      return { ...transformBox(el, t), size: el.size * t.scale };
    case 'text':
      return {
        ...transformBox(el, t),
        fontSize: el.fontSize * t.scale,
        ...(el.width ? { width: el.width * t.scale } : {}),
      };
    case 'sticky':
      // The note's writing grows and shrinks with it.
      return { ...transformBox(el, t), scale: (el.scale ?? el.w / STICKY_SIZE) * t.scale };
    case 'table':
      return {
        ...transformBox(el, t),
        fontSize: el.fontSize * t.scale,
        colWidths: el.colWidths.map((w) => w * t.scale),
      };
    default:
      return transformBox(el, t);
  }
}

/** The two ends of a line or arrow shape. */
export function lineEnds(b: Box): [number, number, number, number] {
  const dx = (Math.cos(b.rotation) * b.w) / 2;
  const dy = (Math.sin(b.rotation) * b.w) / 2;
  return [b.cx - dx, b.cy - dy, b.cx + dx, b.cy + dy];
}

/** Is the world point on the element, within `tol` world units? */
export function hitElement(el: SceneElement, x: number, y: number, tol: number): boolean {
  const bounds = boundsOf(el);
  if (x < bounds.minX - tol || x > bounds.maxX + tol || y < bounds.minY - tol || y > bounds.maxY + tol) {
    return false;
  }

  if (el.type === 'stroke') {
    const reach = el.size / 2 + tol;
    const p = el.points;
    if (p.length === 3) return Math.hypot(p[0] - x, p[1] - y) <= reach;
    for (let i = 0; i + 5 < p.length; i += 3) {
      if (distPointSeg2(x, y, p[i], p[i + 1], p[i + 3], p[i + 4]) <= reach * reach) return true;
    }
    return false;
  }

  if (el.type === 'shape' && (el.kind === 'line' || el.kind === 'arrow')) {
    const p = routePoints(el);
    const reach = el.size / 2 + tol;
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (distPointSeg2(x, y, p[i], p[i + 1], p[i + 2], p[i + 3]) <= reach * reach) return true;
    }
    return false;
  }

  const local = toLocal(el, x, y);
  return Math.abs(local.x) <= el.w / 2 + tol && Math.abs(local.y) <= el.h / 2 + tol;
}

/** Does a lasso loop (flat [x, y, …]) capture the element? */
export function lassoHits(el: SceneElement, poly: number[]): boolean {
  if (el.type === 'stroke') {
    // Most of the stroke must be inside, so brushing past a long line does not grab it.
    const p = el.points;
    let inside = 0;
    for (let i = 0; i < p.length; i += 3) if (pointInPolygon(p[i], p[i + 1], poly)) inside++;
    return inside * 2 >= p.length / 3;
  }
  if (pointInPolygon(el.cx, el.cy, poly)) return true;
  // A big object counts once most of its corners are inside.
  let corners = 0;
  for (const [x, y] of boxCorners(el)) if (pointInPolygon(x, y, poly)) corners++;
  return corners >= 3;
}

/**
 * A mirrored copy, flipped across (x) or down (y) about a line through (cx, cy). Ink,
 * shapes and pictures mirror; text, notes and tables only move, so they still read.
 */
export function flipElement(el: SceneElement, axis: 'x' | 'y', cx: number, cy: number): SceneElement {
  const mx = (x: number) => (axis === 'x' ? 2 * cx - x : x);
  const my = (y: number) => (axis === 'y' ? 2 * cy - y : y);
  if (el.type === 'stroke') {
    const points = el.points.slice();
    for (let i = 0; i < points.length; i += 3) {
      points[i] = mx(points[i]);
      points[i + 1] = my(points[i + 1]);
    }
    return { ...el, points };
  }
  const moved = { ...el, cx: mx(el.cx), cy: my(el.cy) };
  switch (el.type) {
    case 'shape': {
      if (el.kind === 'line' || el.kind === 'arrow') {
        // A line's turn is its direction: mirroring turns the direction itself.
        return { ...moved, rotation: axis === 'x' ? Math.PI - el.rotation : -el.rotation } as SceneElement;
      }
      if (el.kind === 'triangle') {
        // Its base stays at the bottom of its own frame: flipping down is a half turn too.
        const apex = 1 - (el.apex ?? 0.5);
        return { ...moved, apex, rotation: axis === 'x' ? -el.rotation : Math.PI - el.rotation } as SceneElement;
      }
      return { ...moved, rotation: -el.rotation } as SceneElement;
    }
    case 'image':
      return {
        ...moved,
        rotation: -el.rotation,
        ...(axis === 'x' ? { flipX: !el.flipX || undefined } : { flipY: !el.flipY || undefined }),
      } as SceneElement;
    default:
      return moved as SceneElement;
  }
}
