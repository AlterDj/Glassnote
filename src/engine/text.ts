/** Text layout shared by the canvas renderer and the on-canvas text editor. */

export const FONT_FAMILY = '"Instrument Sans Variable", system-ui, sans-serif';
export const FONT_WEIGHT = 450;
export const LINE_HEIGHT = 1.3;

export const STICKY_SIZE = 168;
export const STICKY_PAD = 14;
const STICKY_FONT_MAX = 22;
const STICKY_FONT_MIN = 8;

export const fontFor = (fontSize: number) => `${FONT_WEIGHT} ${fontSize}px ${FONT_FAMILY}`;

/** Width of one line of text at a font size, in the same units as the font size. */
export type Measure = (text: string, fontSize: number) => number;

let measureCtx: CanvasRenderingContext2D | null = null;

/** Measure with the real font, via an off-screen canvas. */
export const canvasMeasure: Measure = (text, fontSize) => {
  measureCtx ??= document.createElement('canvas').getContext('2d')!;
  measureCtx.font = fontFor(fontSize);
  return measureCtx.measureText(text).width;
};

/** Break text into lines no wider than `maxWidth`, splitting words only when one cannot fit. */
export function wrapText(text: string, maxWidth: number, fontSize: number, measure: Measure) {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate, fontSize) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      // The word alone may still be too wide: break it character by character.
      let piece = '';
      for (const ch of word) {
        if (piece && measure(piece + ch, fontSize) > maxWidth) {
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

/** The largest font size at which the text fits inside a sticky note, and its lines at that size. */
export function fitSticky(text: string, w: number, h: number, measure: Measure) {
  // A note scaled by the lasso scales its padding and type with it.
  const k = w / STICKY_SIZE;
  const pad = STICKY_PAD * k;
  const innerW = w - pad * 2;
  const innerH = h - pad * 2;
  let fontSize = STICKY_FONT_MAX * k;
  let lines = wrapText(text, innerW, fontSize, measure);
  while (fontSize > STICKY_FONT_MIN * k && lines.length * fontSize * LINE_HEIGHT > innerH) {
    fontSize -= k;
    lines = wrapText(text, innerW, fontSize, measure);
  }
  return { fontSize, lines, pad };
}

/** The exact box a block of unwrapped text occupies. */
export function measureTextBox(text: string, fontSize: number, measure: Measure) {
  const lines = text.split('\n');
  let w = 0;
  for (const line of lines) w = Math.max(w, measure(line, fontSize));
  // An empty box still needs room for the caret.
  return {
    w: Math.max(w, fontSize * 0.6),
    h: lines.length * fontSize * LINE_HEIGHT,
    lines,
  };
}
