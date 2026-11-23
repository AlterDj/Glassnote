/**
 * The basics of laying out typed text: its font and style, how it is measured, the line
 * height, and wrapping. Both plain text (text.ts) and rich text (richText.ts) build on these.
 */

export type TextFont = 'sans' | 'mono' | 'hand';

/** How typed text looks: its font and how bold. */
export interface TextStyle {
  font: TextFont;
  weight: number;
  /** Slanted (italic pieces of rich text). */
  italic?: boolean;
}

/** Width of one line of text at a font size, in the same units as the font size. */
export type Measure = (text: string, fontSize: number, style?: TextStyle) => number;

/** Lines of text sit this many times their font size apart. */
export const LINE_HEIGHT = 1.3;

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
