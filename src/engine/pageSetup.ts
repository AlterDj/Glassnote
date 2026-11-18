/**
 * Class mode: a note laid out as real pages (A4, A3…) in one column, instead of an
 * endless canvas. Everything here is plain geometry in world units, which are CSS pixels
 * at 96 to the inch, so an A4 page is 794 × 1123.
 *
 * Pages do not own the things written on them: an element belongs to whichever page
 * holds its centre. That keeps every tool working unchanged, and lets the number of
 * pages follow the writing (and undo) without any bookkeeping.
 */

import { PAGE_GAP } from './pages';
import type { Bounds, Paper } from './types';

export type PageSize = 'A5' | 'A4' | 'A3' | 'Letter';
export type Orientation = 'portrait' | 'landscape';
export type LineSpacing = 'narrow' | 'college' | 'wide';
export type PageTemplate = 'plain' | 'cornell';

export interface PageSetup {
  /** Switched back to the endless canvas; the pages are kept to come back to. */
  off?: boolean;
  size: PageSize;
  orientation: Orientation;
  /** The top-left corner of page 1, in world units. */
  x: number;
  y: number;
  /** At least this many pages; more show when writing reaches further down. */
  minPages: number;
  spacing: LineSpacing;
  /** A red margin line down the left of each page. */
  margin: boolean;
  /** Topic and date lines across the top of each page. */
  header: boolean;
  /** The page number at the foot of each page. */
  numbers: boolean;
  template: PageTemplate;
  /** Add a page when writing reaches the last one. */
  auto: boolean;
}

/** Millimetres to world units. */
export const MM = 96 / 25.4;

export const PAGE_SIZES: Record<PageSize, { label: string; w: number; h: number }> = {
  A5: { label: 'A5', w: 148, h: 210 },
  A4: { label: 'A4', w: 210, h: 297 },
  A3: { label: 'A3', w: 297, h: 420 },
  Letter: { label: 'Letter', w: 215.9, h: 279.4 },
};

/** Ruled line spacing, in millimetres: narrow, college and wide rule. */
export const LINE_SPACING: Record<LineSpacing, number> = { narrow: 6, college: 7.1, wide: 8.7 };

/** Grid squares and dot pitch on a page, in millimetres. */
export const PAGE_GRID_MM = 5;

export { PAGE_GAP };

export function defaultSetup(): PageSetup {
  return {
    size: 'A4',
    orientation: 'portrait',
    x: 0,
    y: 0,
    minPages: 1,
    spacing: 'college',
    margin: true,
    header: true,
    numbers: true,
    template: 'plain',
    auto: true,
  };
}

/** The desk the pages lie on: a little darker than light paper, deeper than dark paper. */
export function deskColor(paperDark: boolean): string {
  return paperDark ? '#111215' : '#e3e4e8';
}

/** What fills the screen behind everything: the paper, or the desk around pages. */
export function backdropColor(paper: Paper, paperDark: boolean): string {
  return activePages(paper) ? deskColor(paperDark) : paper.color;
}

/** The pages in use, or null when the note is an endless canvas. */
export function activePages(paper: Paper): PageSetup | null {
  return paper.pages && !paper.pages.off ? paper.pages : null;
}

/** A page's size in world units, turned for landscape. */
export function pageSize(s: Pick<PageSetup, 'size' | 'orientation'>): { w: number; h: number } {
  const p = PAGE_SIZES[s.size] ?? PAGE_SIZES.A4;
  const w = p.w * MM;
  const h = p.h * MM;
  return s.orientation === 'landscape' ? { w: h, h: w } : { w, h };
}

/** Page `i` (from 0), in world units. */
export function pageRect(s: PageSetup, i: number): Bounds {
  const { w, h } = pageSize(s);
  const top = s.y + i * (h + PAGE_GAP);
  return { minX: s.x, minY: top, maxX: s.x + w, maxY: top + h };
}

/** Which page slot a height falls in (it may be in the gap below that page). */
export function pageIndexAt(s: PageSetup, y: number): number {
  const { h } = pageSize(s);
  return Math.max(0, Math.floor((y - s.y) / (h + PAGE_GAP)));
}

/** The page under a point, or null over the desk around the pages. */
export function pageAt(s: PageSetup, count: number, x: number, y: number): number | null {
  const i = pageIndexAt(s, y);
  if (i >= count) return null;
  const r = pageRect(s, i);
  return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY ? i : null;
}

/** How many pages there are: at least `minPages`, and enough to hold everything written. */
export function pageCount(s: PageSetup, contents: Bounds | null): number {
  if (!contents) return Math.max(1, s.minPages);
  const last = pageIndexAt(s, contents.maxY - 1);
  return Math.max(1, s.minPages, last + 1);
}

/** All the pages together, in world units. */
export function pagesBounds(s: PageSetup, count: number): Bounds {
  const first = pageRect(s, 0);
  const last = pageRect(s, Math.max(0, count - 1));
  return { minX: first.minX, minY: first.minY, maxX: last.maxX, maxY: last.maxY };
}

/** The faint "Add page" place below the last page. */
export function ghostRect(s: PageSetup, count: number): Bounds {
  const last = pageRect(s, count - 1);
  return { minX: last.minX, minY: last.maxY + PAGE_GAP, maxX: last.maxX, maxY: last.maxY + PAGE_GAP + 34 * MM };
}

/**
 * Where the printed guides sit on a page, in world units from its top-left corner: the
 * first and last ruled line, the line pitch, the margin line, and the Cornell columns.
 */
export function pageGuides(s: PageSetup) {
  const { w, h } = pageSize(s);
  const step = LINE_SPACING[s.spacing] * MM;
  const headerH = s.header ? 16 * MM : 0;
  const top = 12 * MM + headerH;
  const bottom = h - 14 * MM;
  const cornell = s.template === 'cornell';
  return {
    w,
    h,
    step,
    top,
    bottom,
    /** The header's writing line, or null without a header. */
    headerY: s.header ? 12 * MM + 9 * MM : null,
    /** The left margin line, or null. */
    marginX: cornell ? null : s.margin ? 25 * MM : null,
    /** Cornell: the cue column's edge and the top of the summary box. */
    cueX: cornell ? w * 0.3 : null,
    summaryY: cornell ? h * 0.78 : null,
    /** The baseline of the page number, or null. */
    numberY: s.numbers ? h - 7 * MM : null,
  };
}

/**
 * Pages placed around writing that is already there: page 1's corner a little above and
 * to the left of it, and enough pages to hold all of it. With nothing written, page 1
 * sits at the corner of what is on screen.
 */
export function setupAround(base: PageSetup, contents: Bounds | null, viewCorner: { x: number; y: number }): PageSetup {
  const pad = 14 * MM;
  const x = contents ? contents.minX - pad : viewCorner.x + 16;
  const y = contents ? contents.minY - pad - (base.header ? 16 * MM : 0) : viewCorner.y + 16;
  const placed = { ...base, off: false, x: Math.round(x), y: Math.round(y) };
  return { ...placed, minPages: pageCount({ ...placed, minPages: 1 }, contents) };
}
