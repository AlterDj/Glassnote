/**
 * Class mode: a note laid out as real pages (A4, A3…), instead of an endless canvas.
 * Everything here is plain geometry in world units, which are CSS pixels at 96 to the
 * inch, so an A4 page is 794 × 1123.
 *
 * Pages lie in one column (Scroll) or one row (Flip). They do not own the things written
 * on them: an element belongs to whichever page holds its centre. That keeps every tool
 * working unchanged, and lets the number of pages follow the writing (and undo) without
 * any bookkeeping. Nothing may live outside the pages: the engine keeps it on them.
 */

import { PAGE_GAP } from './pages';
import type { Bounds, Paper } from './types';

export type PageSize = 'A5' | 'A4' | 'A3' | 'Letter';
export type Orientation = 'portrait' | 'landscape';
export type LineSpacing = 'narrow' | 'college' | 'wide';
export type PageTemplate = 'plain' | 'cornell';
/** Scroll: pages one under another. Flip: pages side by side, turned one (or two) at a time. */
export type PageFlow = 'scroll' | 'flip';

/** What a page's header says when it fills itself; either can be changed by hand. */
export interface PageHeader {
  topic?: string;
  date?: string;
}

export interface PageSetup {
  /** Left over from notes that could switch back to the canvas: such a note is a canvas. */
  off?: boolean;
  size: PageSize;
  orientation: Orientation;
  /** The top-left corner of page 1, in world units. */
  x: number;
  y: number;
  /** At least this many pages; more show when writing reaches further on. */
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
  /** How the pages follow one another; Scroll when unset. */
  flow?: PageFlow;
  /** On ruled pages, finished words settle onto the printed lines. On when unset. */
  lines?: boolean;
  /** The header shows the note's title and the page's date by itself. On when unset. */
  autoHeader?: boolean;
  /** Per page, in page order: what its header says. */
  headers?: PageHeader[];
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

/** Space kept clear inside a page's edge when something is fitted onto it. */
export const PAGE_INSET = 6 * MM;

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
    flow: 'scroll',
    lines: true,
    autoHeader: true,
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

export function flowOf(s: Pick<PageSetup, 'flow'>): PageFlow {
  return s.flow === 'flip' ? 'flip' : 'scroll';
}

/** A page's size in world units, turned for landscape. */
export function pageSize(s: Pick<PageSetup, 'size' | 'orientation'>): { w: number; h: number } {
  const p = PAGE_SIZES[s.size] ?? PAGE_SIZES.A4;
  const w = p.w * MM;
  const h = p.h * MM;
  return s.orientation === 'landscape' ? { w: h, h: w } : { w, h };
}

/** From one page to the next, in world units. */
export function pagePitch(s: PageSetup): { dx: number; dy: number } {
  const { w, h } = pageSize(s);
  return flowOf(s) === 'flip' ? { dx: w + PAGE_GAP, dy: 0 } : { dx: 0, dy: h + PAGE_GAP };
}

/** Page `i` (from 0), in world units. */
export function pageRect(s: PageSetup, i: number): Bounds {
  const { w, h } = pageSize(s);
  const { dx, dy } = pagePitch(s);
  const left = s.x + i * dx;
  const top = s.y + i * dy;
  return { minX: left, minY: top, maxX: left + w, maxY: top + h };
}

/** Which page slot a point falls in (it may be in the gap after that page). */
export function pageIndexAt(s: PageSetup, x: number, y: number): number {
  const { dx, dy } = pagePitch(s);
  const along = dx ? (x - s.x) / dx : (y - s.y) / dy;
  return Math.max(0, Math.floor(along));
}

/** The page under a point, or null over the desk around the pages. */
export function pageAt(s: PageSetup, count: number, x: number, y: number): number | null {
  const i = pageIndexAt(s, x, y);
  if (i >= count) return null;
  const r = pageRect(s, i);
  return x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY ? i : null;
}

/** The page something belongs to: the one that holds its centre, kept within the pages. */
export function pageOf(s: PageSetup, count: number, b: Bounds): number {
  return Math.min(Math.max(0, count - 1), pageIndexAt(s, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2));
}

/** How many pages there are: at least `minPages`, and enough to hold everything written. */
export function pageCount(s: PageSetup, contents: Bounds | null): number {
  if (!contents) return Math.max(1, s.minPages);
  const last = pageIndexAt(s, contents.maxX - 1, contents.maxY - 1);
  return Math.max(1, s.minPages, last + 1);
}

/** All the pages together, in world units. */
export function pagesBounds(s: PageSetup, count: number): Bounds {
  const first = pageRect(s, 0);
  const last = pageRect(s, Math.max(0, count - 1));
  return { minX: first.minX, minY: first.minY, maxX: last.maxX, maxY: last.maxY };
}

/** The faint "Add page" place after the last page: below it, or beside it when flipping. */
export function ghostRect(s: PageSetup, count: number): Bounds {
  const last = pageRect(s, count - 1);
  if (flowOf(s) === 'flip') {
    return { minX: last.maxX + PAGE_GAP, minY: last.minY, maxX: last.maxX + PAGE_GAP + 40 * MM, maxY: last.maxY };
  }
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

/** Where text and tables start on a page: just past the margin (or the cue column). */
export function writingLeft(s: PageSetup): number {
  const g = pageGuides(s);
  return (g.cueX ?? g.marginX ?? 12 * MM) + 2.5 * MM;
}

/**
 * The nearest printed rule to a height on ruled page `i`, or null when the height is
 * outside the ruled area (the header, the foot) or the page is not ruled.
 */
export function ruleNear(s: PageSetup, paper: Paper, i: number, y: number): number | null {
  if (paper.pattern !== 'ruled') return null;
  const g = pageGuides(s);
  const top = pageRect(s, i).minY;
  const local = y - top;
  if (local < g.top - g.step * 0.6 || local > g.bottom + g.step * 0.6) return null;
  const k = Math.round((local - g.top) / g.step);
  const max = Math.floor((g.bottom - g.top) / g.step + 0.001);
  return top + g.top + Math.max(0, Math.min(max, k)) * g.step;
}

/**
 * How to bring something with bounds `b` fully onto page rectangle `r`: a slide, and a
 * shrink when it is larger than the page (about its own top-left corner, then slid).
 * Identity when it already fits.
 */
export function fitOnto(
  b: Bounds,
  r: Bounds,
  inset = PAGE_INSET,
): { scale: number; ox: number; oy: number; dx: number; dy: number } {
  const inner = { minX: r.minX + inset, minY: r.minY + inset, maxX: r.maxX - inset, maxY: r.maxY - inset };
  const bw = b.maxX - b.minX;
  const bh = b.maxY - b.minY;
  const tooBig = bw > r.maxX - r.minX || bh > r.maxY - r.minY;
  const scale = tooBig
    ? Math.min(1, (inner.maxX - inner.minX) / Math.max(1e-6, bw), (inner.maxY - inner.minY) / Math.max(1e-6, bh))
    : 1;
  const w = bw * scale;
  const h = bh * scale;
  // After shrinking about the top-left, slide so it sits inside (the page, or the inset area).
  const box = scale < 1 ? inner : r;
  let x = b.minX;
  let y = b.minY;
  if (x < box.minX) x = box.minX;
  if (x + w > box.maxX) x = box.maxX - w;
  if (y < box.minY) y = box.minY;
  if (y + h > box.maxY) y = box.maxY - h;
  return { scale, ox: b.minX, oy: b.minY, dx: x - b.minX, dy: y - b.minY };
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

/** Today's date as a page header shows it, e.g. "19 Nov 2026". */
export function headerDate(d = new Date()): string {
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
