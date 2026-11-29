/**
 * Where a piece of typed text sits on the canvas: the characters [start, end) of a text
 * box, a note or a table cell, as rectangles round each line they cover. Laid out with
 * the same calls the painter uses, so highlights (found words, spelling) land on the
 * words. Pure: the measure is passed in.
 */

import type { BlockLayout } from './blocks';
import { pieceStyle } from './richText';
import { stackLines } from './blocks';
import { cellRect, cellStyle, layoutTable } from './table/layout';
import { LINE_HEIGHT, layoutText, stickyLayout, styleOf, type Measure, type TextStyle } from './text';
import type { Bounds, SceneElement } from './types';

/** A rectangle on the canvas: four corners [x0, y0, … x3, y3] in world units (things can be turned). */
export type Quad = number[];

/** The text a place holds: a text box or note, or one cell of a table. */
export function textOf(el: SceneElement, cell?: [number, number]): string | null {
  if (cell) return el.type === 'table' ? (el.rows[cell[0]]?.[cell[1]]?.text ?? null) : null;
  return el.type === 'text' || el.type === 'sticky' ? el.text : null;
}

/** Lines as drawn, in the element's own frame (its middle at 0, before turning). */
interface Placed {
  layout: BlockLayout;
  left: number;
  top: number;
  fontSize: number;
  base: TextStyle;
  align: 'left' | 'center' | 'right' | undefined;
}

function placed(el: SceneElement, measure: Measure, cell?: [number, number]): Placed | null {
  if (el.type === 'text' && !cell) {
    const { layout } = layoutText(el, measure);
    // Plain lines align within the box as stored, as the painter does.
    if (!layout.markers.length && !layout.bars.length && !layout.callouts.length)
      for (const l of layout.lines) l.room = el.w;
    return { layout, left: -el.w / 2, top: -el.h / 2, fontSize: el.fontSize, base: styleOf(el), align: el.align };
  }
  if (el.type === 'sticky' && !cell) {
    const fit = stickyLayout(el, measure);
    const textH = fit.layout.h;
    const top = el.valign === 'middle' ? Math.max(-textH / 2, -el.h / 2 + fit.pad) : -el.h / 2 + fit.pad;
    return {
      layout: fit.layout,
      left: -el.w / 2 + fit.pad,
      top,
      fontSize: fit.fontSize,
      base: styleOf(el),
      align: el.align,
    };
  }
  if (el.type === 'table' && cell) {
    const L = layoutTable(el, measure);
    const [r, c] = cell;
    const cl = L.cells[r]?.[c];
    if (!cl || cl.covered) return null;
    const b = cellRect(L, r, c);
    const base = cellStyle(el, r, c);
    const rich =
      cl.rich ?? cl.lines.map((t) => ({ text: t, w: 0, pieces: t ? [{ text: t, x: 0, w: 0, flags: 0 }] : [] }));
    return {
      layout: stackLines(rich, el.fontSize, 0),
      left: -el.w / 2 + b.x + L.pad,
      top: -el.h / 2 + b.y + L.pad,
      fontSize: el.fontSize,
      base,
      align: 'left',
    };
  }
  return null;
}

/** Where along a line its k-th character starts, from the line's own start. */
function xAt(line: BlockLayout['lines'][number], k: number, p: Placed, measure: Measure): number {
  let at = 0;
  for (const piece of line.pieces) {
    const n = piece.text.length;
    if (k <= at + n) return piece.x + measure(piece.text.slice(0, k - at), p.fontSize, pieceStyle(p.base, piece.flags));
    at += n;
  }
  return line.w;
}

/**
 * Rectangles round the characters [start, end) of a place's text, one per line they
 * cover, as quads in world units. Empty when the text is not drawn (a covered cell).
 */
export function rangeQuads(
  el: SceneElement,
  start: number,
  end: number,
  measure: Measure,
  cell?: [number, number],
): Quad[] {
  const text = textOf(el, cell);
  const p = text === null ? null : placed(el, measure, cell);
  if (!p || text === null || !('cx' in el)) return [];
  const lh = p.fontSize * LINE_HEIGHT;
  const out: Quad[] = [];
  // Each line is the next stretch of the text; a wrap or a new paragraph drops the
  // space or line break between them.
  let pos = 0;
  for (const line of p.layout.lines) {
    const from = line.text ? text.indexOf(line.text, pos) : pos;
    if (from < 0) break;
    const to = from + line.text.length;
    pos = to;
    const a = Math.max(start, from);
    const b = Math.min(end, to);
    if (a >= b) continue;
    const offset = p.align === 'center' ? (line.room - line.w) / 2 : p.align === 'right' ? line.room - line.w : 0;
    const x0 = p.left + line.x + offset + xAt(line, a - from, p, measure);
    const x1 = p.left + line.x + offset + xAt(line, b - from, p, measure);
    const y0 = p.top + line.y;
    out.push(turned(el, x0, y0, x1, y0 + lh));
  }
  return out;
}

/** A rectangle in the element's own frame, turned and placed on the canvas. */
function turned(
  el: { cx: number; cy: number; rotation: number },
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Quad {
  const cos = Math.cos(el.rotation);
  const sin = Math.sin(el.rotation);
  const out: number[] = [];
  for (const [x, y] of [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ]) {
    out.push(el.cx + x * cos - y * sin, el.cy + x * sin + y * cos);
  }
  return out;
}

/** The box round some quads, in world units. */
export function quadBounds(quads: readonly Quad[]): Bounds | null {
  if (quads.length === 0) return null;
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const q of quads) {
    for (let i = 0; i < q.length; i += 2) {
      b.minX = Math.min(b.minX, q[i]);
      b.maxX = Math.max(b.maxX, q[i]);
      b.minY = Math.min(b.minY, q[i + 1]);
      b.maxY = Math.max(b.maxY, q[i + 1]);
    }
  }
  return b;
}
