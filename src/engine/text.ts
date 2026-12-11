/** Text layout shared by the canvas renderer and the on-canvas text editor. */

import { isDarkColor } from './types';
import type { TextMark } from './richText';
import { layoutBlocks, type Block, type BlockLayout } from './blocks';
import { LINE_HEIGHT, type Measure, type TextFont, type TextStyle } from './textWrap';

export { LINE_HEIGHT, wrapText, type Measure, type TextFont, type TextStyle } from './textWrap';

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

export const STICKY_SIZE = 168;
export const STICKY_PAD = 14;
const STICKY_FONT_MAX = 22;
const STICKY_FONT_MIN = 8;

/** The CSS size a font is actually drawn at for a nominal size. */
export const drawnSize = (fontSize: number, style: TextStyle = DEFAULT_TEXT_STYLE) =>
  fontSize * TEXT_FONTS[style.font].scale;

export const fontFor = (fontSize: number, style: TextStyle = DEFAULT_TEXT_STYLE) =>
  `${style.italic ? 'italic ' : ''}${style.weight} ${drawnSize(fontSize, style)}px ${TEXT_FONTS[style.font].family}`;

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
 * `stickyScale`). Set to fit, the text also grows as the note is stretched, by as much as
 * the note grew both ways; a set size stays that size and gets more room instead.
 */
export function fitSticky(
  text: string,
  w: number,
  h: number,
  measure: Measure,
  style?: TextStyle,
  opts: { scale?: number; fontSize?: number; marks?: readonly TextMark[]; blocks?: readonly (Block | null)[] } = {},
) {
  const k = opts.scale ?? w / STICKY_SIZE;
  const pad = Math.min(STICKY_PAD * k, w / 4, h / 4);
  const innerW = Math.max(1, w - pad * 2);
  const innerH = h - pad * 2;
  const lay = (size: number): BlockLayout =>
    layoutBlocks(text, opts.marks, opts.blocks, size, measure, style ?? DEFAULT_TEXT_STYLE, innerW);
  if (opts.fontSize) {
    const layout = lay(opts.fontSize * k);
    return { fontSize: opts.fontSize * k, lines: layout.lines.map((l) => l.text), rich: layout.lines, layout, pad };
  }
  const stretched = Math.max(1, Math.min(w, h) / (STICKY_SIZE * k));
  // The largest size, in steps of the note's scale, whose lines fit inside the note.
  let low = STICKY_FONT_MIN;
  let high = Math.max(low, Math.floor(STICKY_FONT_MAX * stretched));
  let layout = lay(high * k);
  if (layout.h > innerH) {
    high--;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (lay(mid * k).h > innerH) high = mid - 1;
      else low = mid;
    }
    layout = lay(low * k);
  }
  const fontSize = (layout.h > innerH ? low : high) * k;
  return { fontSize, lines: layout.lines.map((l) => l.text), rich: layout.lines, layout, pad };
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
    blocks?: (Block | null)[];
  },
  measure: Measure,
) {
  return fitSticky(el.text, el.w, el.h, measure, styleOf(el), {
    scale: stickyScale(el),
    fontSize: el.fontSize,
    marks: el.marks,
    blocks: el.blocks,
  });
}

/**
 * A text box's lines and size: one line per line typed, or wrapped within its set width.
 * Empty boxes keep room for the caret.
 */
export function layoutText(
  el: {
    text: string;
    fontSize: number;
    width?: number;
    font?: TextFont;
    weight?: number;
    marks?: TextMark[];
    blocks?: (Block | null)[];
  },
  measure: Measure,
) {
  const layout = layoutBlocks(el.text, el.marks, el.blocks, el.fontSize, measure, styleOf(el), el.width);
  const h = layout.h;
  // An empty box still needs room for the caret.
  const w = el.width ?? Math.max(el.fontSize * 0.6, layout.w);
  // Plain lines align within the box itself, as they always have.
  if (!layout.markers.length && !layout.bars.length && !layout.callouts.length) {
    for (const l of layout.lines) l.room = w;
  } else {
    for (const c of layout.callouts) c.w = w;
  }
  return { w, h, lines: layout.lines.map((l) => l.text), rich: layout.lines, layout };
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
