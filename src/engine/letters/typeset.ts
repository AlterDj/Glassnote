/**
 * Draws a word as pen ink in a single-line handwriting font. The letters are ordinary
 * strokes, so they erase, select and export like anything written by hand.
 *
 * The fonts are EMS Casual Hand (print) and EMS Allure (script), SIL Open Font License;
 * see ./fonts/OFL.txt. `glyphs.json` is made from them by scripts/make-letters.mjs.
 */

import glyphData from './glyphs.json';
import { newId, type PenKind, type StrokeElement } from '../types';

export type LetterStyle = 'print' | 'script';

/** Per character: advance width and polylines [x, y, x, y, …], y down, baseline at 0. */
type Glyph = [number, number[][]];
interface FontTable {
  xHeight: number;
  /** Where short letters stand, in font units (not quite 0 in these fonts). */
  baseline: number;
  glyphs: Record<string, Glyph>;
}

const FONTS = glyphData as unknown as Record<LetterStyle, FontTable>;

/** Points along each line are this far apart, in world units, so ink draws smoothly. */
const STEP = 1.5;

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
}

/** Whether every character of `text` can be drawn in this style. */
export function canTypeset(text: string, style: LetterStyle): boolean {
  const glyphs = FONTS[style].glyphs;
  return [...text].every((ch) => ch in glyphs);
}

/** How wide `text` comes out at this x-height. */
export function measureWord(text: string, style: LetterStyle, xHeight: number): number {
  const font = FONTS[style];
  const scale = xHeight / font.xHeight;
  let w = 0;
  for (const ch of text) w += (font.glyphs[ch] ?? font.glyphs['?'])[0];
  return w * scale;
}

/** The word as strokes, one per line of each letter, left to right. */
export function typesetWord(text: string, o: TypesetOptions): StrokeElement[] {
  const font = FONTS[o.style];
  const scale = o.xHeight / font.xHeight;
  const out: StrokeElement[] = [];
  let advance = 0;
  for (const ch of text) {
    const [adv, lines] = font.glyphs[ch] ?? font.glyphs['?'];
    for (const line of lines) {
      const points: number[] = [];
      for (let i = 0; i < line.length; i += 2) {
        const x = o.x + (advance + line[i]) * scale;
        const y = o.baseline + (line[i + 1] - font.baseline) * scale;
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
    advance += adv;
  }
  return out;
}

const round = (v: number) => Math.round(v * 100) / 100;
