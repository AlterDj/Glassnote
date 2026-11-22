/**
 * Draws a word as pen ink in a single-line handwriting font. The letters are ordinary
 * strokes, so they erase, select and export like anything written by hand.
 *
 * Three styles: EMS Casual Hand (print) and EMS Allure (script), SIL Open Font License,
 * see ./fonts/OFL.txt (`glyphs.json` is made from them by scripts/make-letters.mjs), and
 * the person's own letters from the My handwriting sheet ('mine'). Letters missing from
 * their set are borrowed from print, sized to match.
 *
 * Any style can also take on the way a word was written: its lean and its width.
 */

import glyphData from './glyphs.json';
import { wordMetrics } from '../ink/neaten';
import { newId, type PenKind, type StrokeElement } from '../types';

export type LetterStyle = 'print' | 'script' | 'mine';

/** Advance width and polylines [x, y, x, y, …], y down; units are the table's own. */
export type Glyph = [number, number[][]];

/** A set of letters. A character may have several drawings; one is picked each time. */
export interface FontTable {
  /** Height of a lowercase x, in the table's units. */
  xHeight: number;
  /** Where short letters stand, in the table's units. */
  baseline: number;
  glyphs: Record<string, Glyph | Glyph[]>;
}

const BUILT_IN = glyphData as unknown as Record<'print' | 'script', FontTable>;
let mine: FontTable | null = null;

/** Hand the typesetter the person's own letters (or none). */
export function setMyHandwriting(table: FontTable | null): void {
  mine = table && Object.keys(table.glyphs).length ? table : null;
  slants.delete('mine');
}

export function hasMyHandwriting(): boolean {
  return mine !== null;
}

/** Points along each line are this far apart, in world units, so ink draws smoothly. */
const STEP = 1.5;

/** How a word was written, for the letters to take on. */
export interface WrittenShape {
  /** Lean of the letters right of upright, radians. */
  slant: number;
  /** Width of the written word. */
  width: number;
}

export interface TypesetOptions {
  /** Left edge of the word. */
  x: number;
  /** Where the letters stand. */
  baseline: number;
  /** Height of a lowercase x, in world units. */
  xHeight: number;
  style: LetterStyle;
  pen: PenKind;
  color: string;
  size: number;
  /** Lean and stretch the letters to look like the word as written. */
  match?: WrittenShape;
}

const UMLAUTS: Record<string, string> = { ä: 'a', ö: 'o', ü: 'u', Ä: 'A', Ö: 'O', Ü: 'U' };

/** One drawing of a character, and the table it came from. */
function glyphFor(ch: string, style: LetterStyle, pick: number): { glyph: Glyph; table: FontTable } | null {
  if (style === 'mine' && mine) {
    const own = mine.glyphs[ch];
    if (own) return { glyph: choose(own, pick), table: mine };
    // An umlaut nobody wrote: the person's own vowel with two dots above it.
    const base = UMLAUTS[ch] && mine.glyphs[UMLAUTS[ch]];
    if (base) return { glyph: withDots(choose(base, pick), mine, ch !== ch.toLowerCase()), table: mine };
  }
  const table = BUILT_IN[style === 'script' ? 'script' : 'print'];
  const glyph = table.glyphs[ch] ?? table.glyphs['?'];
  return glyph ? { glyph: choose(glyph, pick), table } : null;
}

function choose(g: Glyph | Glyph[], pick: number): Glyph {
  if (typeof g[0] === 'number') return g as Glyph;
  const list = g as Glyph[];
  return list[pick % list.length];
}

function withDots([adv, lines]: Glyph, table: FontTable, capital: boolean): Glyph {
  let top = Infinity;
  for (const l of lines) for (let i = 1; i < l.length; i += 2) top = Math.min(top, l[i]);
  const y = (capital ? top : table.baseline - table.xHeight) - table.xHeight * 0.3;
  const dot = (x: number) => [x, y, x + table.xHeight * 0.04, y + table.xHeight * 0.02];
  return [adv, [...lines, dot(adv * 0.36), dot(adv * 0.62)]];
}

/** Whether every character of `text` can be drawn in this style. */
export function canTypeset(text: string, style: LetterStyle): boolean {
  // Anything missing from the person's own set is borrowed from print, so only the
  // built-in fonts decide what can be drawn.
  const glyphs = BUILT_IN[style === 'script' ? 'script' : 'print'].glyphs;
  return [...text].every((ch) => ch === ' ' || ch in glyphs);
}

/** How wide `text` comes out at this x-height, before any matching. */
export function measureWord(text: string, style: LetterStyle, xHeight: number): number {
  let w = 0;
  [...text].forEach((ch, i) => {
    const g = glyphFor(ch, style, i);
    if (g) w += g.glyph[0] * (xHeight / g.table.xHeight);
  });
  return w;
}

/** How far a style's own letters lean, measured once from its uprights. */
const slants = new Map<LetterStyle, number>();
function styleSlant(style: LetterStyle): number {
  let s = slants.get(style);
  if (s === undefined) {
    const strokes = layout('lhdbkt', {
      x: 0,
      baseline: 0,
      xHeight: 20,
      style,
      pen: 'fineliner',
      color: '',
      size: 1,
    }).lines;
    s = wordMetrics(strokes).slant;
    slants.set(style, s);
  }
  return s;
}

/** The letters' lines in world units, unmatched, and how far they advance. */
function layout(text: string, o: TypesetOptions): { lines: number[][]; width: number } {
  const lines: number[][] = [];
  let advance = 0;
  const seen = new Map<string, number>();
  [...text].forEach((ch) => {
    // Repeated letters take turns between the drawings there are, so they vary.
    const n = seen.get(ch) ?? 0;
    seen.set(ch, n + 1);
    const g = glyphFor(ch, o.style, n + text.length);
    if (!g) return;
    const scale = o.xHeight / g.table.xHeight;
    for (const line of g.glyph[1]) {
      const points: number[] = [];
      for (let i = 0; i < line.length; i += 2) {
        points.push(o.x + advance + line[i] * scale, o.baseline + (line[i + 1] - g.table.baseline) * scale, 0.5);
      }
      lines.push(points);
    }
    advance += g.glyph[0] * scale;
  });
  return { lines, width: advance };
}

/** The word as strokes, one per line of each letter, left to right. */
export function typesetWord(text: string, o: TypesetOptions): StrokeElement[] {
  const { lines, width } = layout(text, o);
  // Taking on the written word: stretched to about its width, leaning as it leaned.
  let sx = 1;
  let shear = 0;
  if (o.match && width > 0) {
    sx = Math.min(1.25, Math.max(0.8, o.match.width / width));
    const lean = Math.max(-0.35, Math.min(0.35, o.match.slant - styleSlant(o.style)));
    shear = Math.tan(lean);
  }
  const out: StrokeElement[] = [];
  for (const line of lines) {
    const points: number[] = [];
    for (let i = 0; i < line.length; i += 3) {
      const x = o.x + (line[i] - o.x) * sx + (o.baseline - line[i + 1]) * shear;
      const y = line[i + 1];
      if (points.length) {
        // Fill in long straight runs so the pen's shape follows them evenly.
        const px = points[points.length - 3];
        const py = points[points.length - 2];
        const n = Math.floor(Math.hypot(x - px, y - py) / STEP);
        for (let k = 1; k < n; k++) {
          points.push(round(px + ((x - px) * k) / n), round(py + ((y - py) * k) / n), 0.5);
        }
      }
      points.push(round(x), round(y), 0.5);
    }
    // A single dot (the top of an i, a full stop) still needs two points to show.
    if (points.length === 3) points.push(points[0] + 0.3, points[1], 0.5);
    out.push({ id: newId(), type: 'stroke', pen: o.pen, color: o.color, size: o.size, points });
  }
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;
