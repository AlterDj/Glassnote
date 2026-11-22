/** Text layout shared by the canvas renderer and the on-canvas text editor. */

import { isDarkColor } from './types';
import { layoutRich, type RichLine, type TextMark } from './richText';

export type TextFont = 'sans' | 'mono' | 'hand';

/** How typed text looks: its font and how bold. */
export interface TextStyle {
  font: TextFont;
  weight: number;
  /** Slanted (italic pieces of rich text). */
  italic?: boolean;
}

/**
 * The three typed fonts, all bundled so they work offline. `scale` evens out how large
 * each looks at the same size: Caveat is drawn small, JetBrains Mono wide.
 */
export const TEXT_FONTS: Record<TextFont, { family: string; scale: number }> = {
  sans: { family: '"Instrument Sans Variable", system-ui, sans-serif', scale: 1 },
  mono: { family: '"JetBrains Mono Variable", ui-monospace, monospace', scale: 0.9 },
  hand: { family: '"Caveat Variable", "Segoe Print", cursive', scale: 1.25 },
};

/** Text written before fonts could be chosen keeps the look it always had. */
export const DEFAULT_TEXT_STYLE: TextStyle = { font: 'sans', weight: 450 };

export const styleOf = (el: { font?: TextFont; weight?: number }): TextStyle => ({
  font: el.font ?? DEFAULT_TEXT_STYLE.font,
  weight: el.weight ?? DEFAULT_TEXT_STYLE.weight,
});

export const FONT_FAMILY = TEXT_FONTS.sans.family;
export const FONT_WEIGHT = DEFAULT_TEXT_STYLE.weight;
export const LINE_HEIGHT = 1.3;

export const STICKY_SIZE = 168;
export const STICKY_PAD = 14;
const STICKY_FONT_MAX = 22;
const STICKY_FONT_MIN = 8;

/** The CSS size a font is actually drawn at for a nominal size. */
export const drawnSize = (fontSize: number, style: TextStyle = DEFAULT_TEXT_STYLE) =>
  fontSize * TEXT_FONTS[style.font].scale;

export const fontFor = (fontSize: number, style: TextStyle = DEFAULT_TEXT_STYLE) =>
  `${style.italic ? 'italic ' : ''}${style.weight} ${drawnSize(fontSize, style)}px ${TEXT_FONTS[style.font].family}`;

/** Width of one line of text at a font size, in the same units as the font size. */
export type Measure = (text: string, fontSize: number, style?: TextStyle) => number;

let measureCtx: CanvasRenderingContext2D | null = null;

/** Measure with the real font, via an off-screen canvas. */
const measured = new Map<string, number>();

export const canvasMeasure: Measure = (text, fontSize, style) => {
  const font = fontFor(fontSize, style);
  const key = `${font}\u0000${text}`;
  const known = measured.get(key);
  if (known !== undefined) return known;
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = font;
  const width = measureCtx.measureText(text).width;
  // Plenty for a note's worth of text; old entries are simply dropped.
  if (measured.size > 20000) measured.clear();
  measured.set(key, width);
  return width;
};

let generation = 0;

/** Bumped whenever measured widths are forgotten, so layouts built on them are redone. */
export const measureGeneration = () => generation;

/** Forget measured widths: a font has finished loading, so they may have changed. */
export function forgetMeasurements(): void {
  measured.clear();
  generation++;
}

/** Break text into lines no wider than `maxWidth`, splitting words only when one cannot fit. */
export function wrapText(text: string, maxWidth: number, fontSize: number, measure: Measure, style?: TextStyle) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, fontSize, style) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // The word alone may still be too wide: break it character by character.
      let piece = '';
      for (const ch of word) {
        if (piece && measure(piece + ch, fontSize, style) > maxWidth) {
          lines.push(piece);
          piece = ch;
        } else {
          piece += ch;
        }
      }
      line = piece;
    }
    lines.push(line);
  }
  return lines;
}

/** How large a note's writing is drawn: its own scale, or (older notes) its width over the standard. */
export const stickyScale = (el: { w: number; scale?: number }) => el.scale ?? el.w / STICKY_SIZE;

/** The text colour that reads on a note's paper. */
export const stickyInk = (paper: string) =>
  isDarkColor(paper) ? 'rgba(244, 244, 246, 0.94)' : 'rgba(27, 27, 31, 0.9)';

/** The sizes a note's text can be set to (before its scale); absent is "shrink to fit". */
export const STICKY_TEXT_SIZES = [14, 18, 24];

/**
 * The text of a sticky note laid out inside it: the largest size at which it fits (or the
 * size set), its lines at that size, and the padding. `scale` is the note's own (see
 * `stickyScale`), so stretching a note gives its text more room rather than more size.
 */
export function fitSticky(
  text: string,
  w: number,
  h: number,
  measure: Measure,
  style?: TextStyle,
  opts: { scale?: number; fontSize?: number; marks?: readonly TextMark[] } = {},
) {
  const k = opts.scale ?? w / STICKY_SIZE;
  const pad = Math.min(STICKY_PAD * k, w / 4, h / 4);
  const innerW = Math.max(1, w - pad * 2);
  const innerH = h - pad * 2;
  const lay = (size: number): RichLine[] =>
    layoutRich(text, opts.marks, size, measure, style ?? DEFAULT_TEXT_STYLE, innerW);
  let fontSize = opts.fontSize ? opts.fontSize * k : STICKY_FONT_MAX * k;
  let rich = lay(fontSize);
  while (!opts.fontSize && fontSize > STICKY_FONT_MIN * k && rich.length * fontSize * LINE_HEIGHT > innerH) {
    fontSize -= k;
    rich = lay(fontSize);
  }
  return { fontSize, lines: rich.map((l) => l.text), rich, pad };
}

/** A note's text as drawn: `fitSticky` with the note's own settings. */
export function stickyLayout(
  el: {
    text: string;
    w: number;
    h: number;
    scale?: number;
    fontSize?: number;
    font?: TextFont;
    weight?: number;
    marks?: TextMark[];
  },
  measure: Measure,
) {
  return fitSticky(el.text, el.w, el.h, measure, styleOf(el), {
    scale: stickyScale(el),
    fontSize: el.fontSize,
    marks: el.marks,
  });
}

/**
 * A text box's lines and size: one line per line typed, or wrapped within its set width.
 * Empty boxes keep room for the caret.
 */
export function layoutText(
  el: { text: string; fontSize: number; width?: number; font?: TextFont; weight?: number; marks?: TextMark[] },
  measure: Measure,
) {
  const rich = layoutRich(el.text, el.marks, el.fontSize, measure, styleOf(el), el.width);
  const h = Math.max(1, rich.length) * el.fontSize * LINE_HEIGHT;
  // An empty box still needs room for the caret.
  const w = el.width ?? Math.max(el.fontSize * 0.6, ...rich.map((l) => l.w));
  return { w, h, lines: rich.map((l) => l.text), rich };
}

/** Where a line starts across a box of width `w` from `left`, for an alignment. */
export function alignX(align: 'left' | 'center' | 'right' | undefined, left: number, w: number): number {
  return align === 'center' ? left + w / 2 : align === 'right' ? left + w : left;
}

/** The exact box a block of unwrapped text occupies. */
export function measureTextBox(text: string, fontSize: number, measure: Measure, style?: TextStyle) {
  const lines = text.split('\n');
  let w = 0;
  for (const line of lines) w = Math.max(w, measure(line, fontSize, style));
  // An empty box still needs room for the caret.
  return {
    w: Math.max(w, fontSize * 0.6),
    h: lines.length * fontSize * LINE_HEIGHT,
    lines,
  };
}
