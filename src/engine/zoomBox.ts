/**
 * The zoom writing box: a magnified strip along the bottom of the screen. You write big
 * and comfortably in it; the ink lands small on the page, inside the target rectangle the
 * box shows. As writing reaches the box's right end the target moves on along the line,
 * and at the margin it drops to the start of the next line.
 *
 * Everything here is plain geometry, in world units for the target and screen pixels for
 * the box.
 */

import { MM, pageGuides, pageRect, ruleNear, writingLeft, type PageSetup } from './pageSetup';
import type { Paper } from './types';

/** Where on a page the box writes, in world units. */
export interface ZoomTarget {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The box on screen, in pixels from the canvas's top-left corner. */
export interface BoxRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How much bigger the box shows the page than the page fit, by default and at most. */
export const BOX_FACTOR = 3;
export const BOX_FACTOR_MIN = 2;
export const BOX_FACTOR_MAX = 4;

/** Writing past this share of the box's width moves the target on. */
export const ADVANCE_AT = 0.8;
/** How far it moves on, as a share of its width (the rest stays in view to carry on from). */
export const ADVANCE_BY = 0.6;

/** The box's magnification: screen pixels per world unit. */
export function boxZoom(t: ZoomTarget, box: BoxRect): number {
  return box.width / t.w;
}

/** A point in the box (screen pixels) on the page (world units). */
export function boxToWorld(t: ZoomTarget, box: BoxRect, sx: number, sy: number): { x: number; y: number } {
  const z = boxZoom(t, box);
  return { x: t.x + (sx - box.left) / z, y: t.y + (sy - box.top) / z };
}

export function insideBox(box: BoxRect, sx: number, sy: number): boolean {
  return sx >= box.left && sx <= box.left + box.width && sy >= box.top && sy <= box.top + box.height;
}

/** The writing area of a page, from its margin to its right edge, in world units. */
function lineSpan(setup: PageSetup, page: number): { left: number; right: number; top: number; bottom: number } {
  const r = pageRect(setup, page);
  const g = pageGuides(setup);
  return { left: r.minX + writingLeft(setup), right: r.maxX - 8 * MM, top: r.minY + g.top, bottom: r.minY + g.bottom };
}

/**
 * A target for a box of this size at `zoom` (screen px per world unit) with its top-left
 * near (x, y) on `page`. On ruled pages a rule sits two thirds of the way down, where the
 * letters' baseline goes. It stays within the page's writing area.
 */
export function targetAt(
  setup: PageSetup,
  paper: Paper,
  page: number,
  box: BoxRect,
  zoom: number,
  x: number,
  y: number,
): ZoomTarget {
  const w = box.width / zoom;
  const h = box.height / zoom;
  const span = lineSpan(setup, page);
  let top = y;
  const rule = ruleNear(setup, paper, page, y + h * 0.66);
  if (rule !== null) top = rule - h * 0.66;
  const left = Math.max(span.left - w * 0.05, Math.min(x, span.right - w));
  top = Math.max(span.top - h * 0.8, Math.min(top, span.bottom - h * 0.66));
  return { page, x: left, y: top, w, h };
}

/** The target after writing that reached `inkRight` (world x): moved on if it got near the end. */
export function advance(setup: PageSetup, paper: Paper, t: ZoomTarget, inkRight: number): ZoomTarget {
  if (inkRight < t.x + t.w * ADVANCE_AT) return t;
  const span = lineSpan(setup, t.page);
  // Already at the end of the line: the next line.
  if (t.x + t.w >= span.right - 0.5) return nextLine(setup, paper, t);
  return { ...t, x: Math.min(t.x + t.w * ADVANCE_BY, span.right - t.w) };
}

/** The start of the next line: back to the margin, one rule (or half a box) down. */
export function nextLine(setup: PageSetup, paper: Paper, t: ZoomTarget): ZoomTarget {
  const span = lineSpan(setup, t.page);
  const step = paper.pattern === 'ruled' ? pageGuides(setup).step : t.h * 0.5;
  const y = t.y + step;
  // Past the last line, it stays on the last line; adding pages is up to the page itself.
  const top = Math.min(y, span.bottom - t.h * 0.66);
  return { ...t, x: span.left - t.w * 0.05, y: top };
}

/** Moved by hand: back or on along the line. */
export function nudge(setup: PageSetup, t: ZoomTarget, direction: 1 | -1): ZoomTarget {
  const span = lineSpan(setup, t.page);
  const x = t.x + direction * t.w * ADVANCE_BY;
  return { ...t, x: Math.max(span.left - t.w * 0.05, Math.min(x, span.right - t.w)) };
}
