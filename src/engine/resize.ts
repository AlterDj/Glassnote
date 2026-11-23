/** Resizing by the handles of a selection frame: corners and the middles of its sides. */

import { toLocal } from './geometry';
import type { Box, SceneElement } from './types';

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

/** Which way each handle points in the box's own frame: -1, 0 or 1 across and down. */
export const HANDLE_DIR: Record<ResizeHandle, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
};

export const CORNERS: ResizeHandle[] = ['nw', 'ne', 'se', 'sw'];
export const SIDES: ResizeHandle[] = ['n', 'e', 's', 'w'];

export const isCorner = (h: ResizeHandle) => h.length === 2;

/** The smallest a box may be made, in world units. */
const MIN_SIZE = 4;

export interface ResizeOptions {
  /** Keep the box's proportions (Shift, or always for pictures). */
  keepAspect: boolean;
  /** Grow and shrink about the middle instead of the opposite side (Alt). */
  fromCentre: boolean;
}

/** Where a handle sits on a box, in world units. */
export function handlePoint(b: Box, h: ResizeHandle): { x: number; y: number } {
  const [dx, dy] = HANDLE_DIR[h];
  const lx = (dx * b.w) / 2;
  const ly = (dy * b.h) / 2;
  const cos = Math.cos(b.rotation);
  const sin = Math.sin(b.rotation);
  return { x: b.cx + lx * cos - ly * sin, y: b.cy + lx * sin + ly * cos };
}

/**
 * A box with one handle dragged to (x, y): the opposite side (or corner) stays where it
 * is, or the middle with `fromCentre`. A side moves only its own edge; a corner moves two.
 * The box never turns inside out: it stops at a small minimum size.
 */
export function resizeBox(b: Box, h: ResizeHandle, x: number, y: number, opts: ResizeOptions): Box {
  const [dx, dy] = HANDLE_DIR[h];
  const p = toLocal(b, x, y);
  const span = (d: number, along: number, size: number) => {
    if (d === 0) return size;
    // From the anchor (the far side, or the middle) out to the pointer.
    const reach = opts.fromCentre ? along * d * 2 : along * d + size / 2;
    return Math.max(MIN_SIZE, reach);
  };
  let w = span(dx, p.x, b.w);
  let hgt = span(dy, p.y, b.h);

  if (opts.keepAspect && b.w > 0 && b.h > 0) {
    if (dx !== 0 && dy !== 0) {
      const k = Math.max(w / b.w, hgt / b.h);
      w = b.w * k;
      hgt = b.h * k;
    } else if (dx !== 0) {
      hgt = (b.h * w) / b.w;
    } else {
      w = (b.w * hgt) / b.h;
    }
  }

  // The new middle, in the box's frame: half the new size out from the fixed side.
  const lx = opts.fromCentre || dx === 0 ? 0 : (dx * (w - b.w)) / 2;
  const ly = opts.fromCentre || dy === 0 ? 0 : (dy * (hgt - b.h)) / 2;
  const cos = Math.cos(b.rotation);
  const sin = Math.sin(b.rotation);
  return { cx: b.cx + lx * cos - ly * sin, cy: b.cy + lx * sin + ly * cos, w, h: hgt, rotation: b.rotation };
}

/**
 * For corners of things that only scale evenly (ink, text, tables, several things at
 * once): the scale, and the point it is about (the opposite corner, or the middle).
 */
export function cornerScale(
  frame: Box,
  h: ResizeHandle,
  start: { x: number; y: number },
  now: { x: number; y: number },
  fromCentre: boolean,
): { ox: number; oy: number; scale: number } {
  const [dx, dy] = HANDLE_DIR[h];
  const anchor = fromCentre ? { x: frame.cx, y: frame.cy } : handlePoint(frame, oppositeOf(h));
  // Measured along the line from the anchor through the handle, so sideways wobble does not count.
  const ux = (dx * frame.w) / 2;
  const uy = (dy * frame.h) / 2;
  const cos = Math.cos(frame.rotation);
  const sin = Math.sin(frame.rotation);
  const axis = { x: ux * cos - uy * sin, y: ux * sin + uy * cos };
  const len = Math.hypot(axis.x, axis.y) || 1;
  const along = (q: { x: number; y: number }) => ((q.x - anchor.x) * axis.x + (q.y - anchor.y) * axis.y) / len;
  const from = along(start);
  const scale = Math.abs(from) < 1e-6 ? 1 : Math.max(0.05, Math.min(20, along(now) / from));
  return { ox: anchor.x, oy: anchor.y, scale };
}

export function oppositeOf(h: ResizeHandle): ResizeHandle {
  const [dx, dy] = HANDLE_DIR[h];
  return (Object.keys(HANDLE_DIR) as ResizeHandle[]).find((k) => HANDLE_DIR[k][0] === -dx && HANDLE_DIR[k][1] === -dy)!;
}

/**
 * Whether a single selected thing can be stretched freely by its handles, rather than
 * only scaled evenly: boxes, ellipses, triangles, sticky notes and pictures.
 */
export function stretchable(el: SceneElement): boolean {
  if (el.type === 'shape') return el.kind !== 'line' && el.kind !== 'arrow';
  return el.type === 'sticky' || el.type === 'image' || el.type === 'frame';
}
