/**
 * Finding typed text in a note: text boxes, notes, table cells and frame names. Matching
 * ignores case and accents ("cafe" finds "Café"), and the matches come in reading order,
 * top to bottom and then left to right. Pure: the measure is passed in.
 */

import { isFrame, labelRect } from './frames';
import { quadBounds, rangeQuads, type Quad } from './textRanges';
import type { Measure } from './text';
import type { Bounds, SceneElement } from './types';

export interface FindMatch {
  id: string;
  /** The table cell it is in, if any. */
  cell?: [number, number];
  /** The frame's name, rather than text inside something. */
  frameName?: boolean;
  start: number;
  end: number;
  /** Where it is drawn, in world units. */
  quads: Quad[];
  bounds: Bounds;
}

/**
 * Text folded for matching: lower case, accents off. `at[i]` is where the i-th folded
 * character came from in the original, so a match can be mapped back.
 */
export function fold(text: string): { folded: string; at: number[] } {
  let folded = '';
  const at: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = text[i].normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
    for (let k = 0; k < f.length; k++) at.push(i);
    folded += f;
  }
  at.push(text.length);
  return { folded, at };
}

/** Where a query occurs in some text, as [start, end) in the original text. */
export function occurrences(text: string, query: string): [number, number][] {
  const q = fold(query.trim()).folded;
  if (!q) return [];
  const { folded, at } = fold(text);
  const out: [number, number][] = [];
  for (let i = folded.indexOf(q); i >= 0; i = folded.indexOf(q, i + q.length)) {
    const end = at[i + q.length - 1] + 1;
    out.push([at[i], end]);
  }
  return out;
}

/** Every match of a query in the note, in reading order. `zoom` sizes frame name labels. */
export function findMatches(
  elements: readonly SceneElement[],
  query: string,
  measure: Measure,
  zoom: number,
): FindMatch[] {
  if (!query.trim()) return [];
  const out: FindMatch[] = [];
  const add = (el: SceneElement, text: string, cell?: [number, number]) => {
    for (const [start, end] of occurrences(text, query)) {
      const quads = rangeQuads(el, start, end, measure, cell);
      const bounds = quadBounds(quads);
      if (bounds) out.push({ id: el.id, ...(cell ? { cell } : {}), start, end, quads, bounds });
    }
  };
  for (const el of elements) {
    if (el.type === 'text' || el.type === 'sticky') add(el, el.text);
    else if (el.type === 'table') {
      el.rows.forEach((row, r) => row.forEach((c, k) => c?.text && add(el, c.text, [r, k])));
    } else if (isFrame(el)) {
      if (occurrences(el.name, query).length === 0) continue;
      // A frame's name is lit as a whole: its label is drawn at a fixed size on screen.
      const b = labelRect(el, zoom);
      out.push({
        id: el.id,
        frameName: true,
        start: 0,
        end: el.name.length,
        quads: [[b.minX, b.minY, b.maxX, b.minY, b.maxX, b.maxY, b.minX, b.maxY]],
        bounds: b,
      });
    }
  }
  // Reading order: by line on the page (things whose tops are close count as one line),
  // then left to right.
  return out.sort((a, b) => {
    const rowA = a.bounds.minY;
    const rowB = b.bounds.minY;
    const tall = Math.min(a.bounds.maxY - rowA, b.bounds.maxY - rowB) / 2;
    if (Math.abs(rowA - rowB) > tall) return rowA - rowB;
    return a.bounds.minX - b.bounds.minX;
  });
}
