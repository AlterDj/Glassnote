/**
 * Tables on the canvas: how a table's cells are laid out. Pure, so painting, export, the
 * engine and tests all agree.
 *
 * A table stores its cells and column widths. Row heights are not stored: each row is as
 * tall as its tallest cell (wrapped text, or handwriting written in the cell), so typing
 * reflows the table. Coordinates here are the table's own: (0, 0) is its top-left corner,
 * before rotation.
 */

import { LINE_HEIGHT, measureGeneration, styleOf, wrapText, type Measure, type TextStyle } from '../text';
import { layoutRich, type RichLine } from '../richText';
import type { TableCell, TableElement } from '../types';

/** Space inside each cell, in font sizes. */
export const CELL_PAD = 0.45;
/** The narrowest a column can be made, in world units. */
export const MIN_COL = 24;

export interface CellLayout {
  /** Wrapped lines of the cell's text; empty for cells covered by a merged one. */
  lines: string[];
  /** The same lines in styled pieces, for cells with bold, italic and so on in them. */
  rich?: RichLine[];
  /** Columns and rows the cell spans (1, 1 for an ordinary cell). */
  cols: number;
  rows: number;
  /** Covered by a merged cell to its left or above. */
  covered: boolean;
}

export interface TableLayout {
  /** Left edge of each column, plus the right edge of the last (length cols + 1). */
  colX: number[];
  /** Top edge of each row, plus the bottom edge of the last (length rows + 1). */
  rowY: number[];
  cells: CellLayout[][];
  width: number;
  height: number;
  pad: number;
}

/** A cell's style: bold for the header row and bold cells. */
export function cellStyle(el: TableElement, r: number, c: number): TextStyle {
  const base = styleOf(el);
  const cell = el.rows[r]?.[c];
  return cell?.bold || (el.header && r === 0) ? { ...base, weight: 650 } : base;
}

/** Which cells are hidden under merged ones. */
function coveredCells(rows: TableCell[][]): boolean[][] {
  const covered = rows.map((row) => row.map(() => false));
  rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (covered[r][c] || !cell.span) return;
      const [rs, cs] = cell.span;
      for (let i = r; i < Math.min(rows.length, r + rs); i++) {
        for (let j = c; j < Math.min(row.length, c + cs); j++) if (i !== r || j !== c) covered[i][j] = true;
      }
    }),
  );
  return covered;
}

/** Layouts already worked out, per table object and measuring function (tables never change in place). */
const cache = new WeakMap<TableElement, { measure: Measure; generation: number; layout: TableLayout }>();

/** Lay out a table: wrapped text in every cell, and each row as tall as it needs to be. */
export function layoutTable(el: TableElement, measure: Measure): TableLayout {
  const hit = cache.get(el);
  const generation = measureGeneration();
  if (hit && hit.measure === measure && hit.generation === generation) return hit.layout;
  const layout = computeLayout(el, measure);
  cache.set(el, { measure, generation, layout });
  return layout;
}

function computeLayout(el: TableElement, measure: Measure): TableLayout {
  const pad = el.fontSize * CELL_PAD;
  const lineH = el.fontSize * LINE_HEIGHT;
  const nRows = el.rows.length;
  const nCols = el.colWidths.length;
  const colX = [0];
  for (const w of el.colWidths) colX.push(colX[colX.length - 1] + w);
  const covered = coveredCells(el.rows);

  const cells: CellLayout[][] = [];
  // Every row fits one line, and any handwriting written in it.
  const need = Array.from({ length: nRows }, (_, r) => Math.max(lineH + pad * 2, el.inkRows?.[r] ?? 0));
  // Merged cells taller than their rows grow the last row they cover.
  const spills: { last: number; first: number; height: number }[] = [];
  for (let r = 0; r < nRows; r++) {
    const row: CellLayout[] = [];
    for (let c = 0; c < nCols; c++) {
      const cell = el.rows[r][c] ?? { text: '' };
      if (covered[r][c]) {
        row.push({ lines: [], cols: 1, rows: 1, covered: true });
        continue;
      }
      const cs = Math.max(1, Math.min(cell.span?.[1] ?? 1, nCols - c));
      const rs = Math.max(1, Math.min(cell.span?.[0] ?? 1, nRows - r));
      const width = colX[c + cs] - colX[c] - pad * 2;
      const wrapAt = Math.max(width, el.fontSize);
      const rich =
        cell.text && cell.marks
          ? layoutRich(cell.text, cell.marks, el.fontSize, measure, cellStyle(el, r, c), wrapAt)
          : undefined;
      const lines = rich
        ? rich.map((l) => l.text)
        : cell.text
          ? wrapText(cell.text, wrapAt, el.fontSize, measure, cellStyle(el, r, c))
          : [''];
      row.push({ lines, rich, cols: cs, rows: rs, covered: false });
      const height = lines.length * lineH + pad * 2;
      if (rs === 1) need[r] = Math.max(need[r], height);
      else spills.push({ first: r, last: r + rs - 1, height });
    }
    cells.push(row);
  }
  for (const s of spills) {
    let have = 0;
    for (let r = s.first; r <= s.last; r++) have += need[r];
    if (s.height > have) need[s.last] += s.height - have;
  }
  const rowY = [0];
  for (const h of need) rowY.push(rowY[rowY.length - 1] + h);
  return { colX, rowY, cells, width: colX[nCols], height: rowY[nRows], pad };
}

/** A world point in the table's own coordinates (top-left origin, unrotated). */
export function toLocal(el: TableElement, x: number, y: number): [number, number] {
  const dx = x - el.cx;
  const dy = y - el.cy;
  const cos = Math.cos(-el.rotation);
  const sin = Math.sin(-el.rotation);
  return [dx * cos - dy * sin + el.w / 2, dx * sin + dy * cos + el.h / 2];
}

/** A point in the table's own coordinates back in the world. */
export function toWorld(el: TableElement, lx: number, ly: number): [number, number] {
  const x = lx - el.w / 2;
  const y = ly - el.h / 2;
  const cos = Math.cos(el.rotation);
  const sin = Math.sin(el.rotation);
  return [el.cx + x * cos - y * sin, el.cy + x * sin + y * cos];
}

/** The cell under a world point (the merged cell, for a covered one), or null. */
export function cellAt(el: TableElement, layout: TableLayout, x: number, y: number): [number, number] | null {
  const [lx, ly] = toLocal(el, x, y);
  if (lx < 0 || ly < 0 || lx > layout.width || ly > layout.height) return null;
  let c = layout.colX.findIndex((edge, i) => i > 0 && lx <= edge) - 1;
  let r = layout.rowY.findIndex((edge, i) => i > 0 && ly <= edge) - 1;
  if (c < 0) c = 0;
  if (r < 0) r = 0;
  // A covered cell belongs to the merged cell above or to its left.
  for (let rr = r; rr >= 0; rr--) {
    for (let cc = c; cc >= 0; cc--) {
      const cl = layout.cells[rr][cc];
      if (!cl.covered && rr + cl.rows > r && cc + cl.cols > c) return [rr, cc];
    }
  }
  return [r, c];
}

/** A cell's rectangle in the table's own coordinates, merged cells included. */
export function cellRect(layout: TableLayout, r: number, c: number): { x: number; y: number; w: number; h: number } {
  const cl = layout.cells[r][c];
  const x = layout.colX[c];
  const y = layout.rowY[r];
  return { x, y, w: layout.colX[c + cl.cols] - x, h: layout.rowY[r + cl.rows] - y };
}

/** Which interior column border (1 … cols-1) is within `tol` of a world point, if any. */
export function borderAt(el: TableElement, layout: TableLayout, x: number, y: number, tol: number): number | null {
  const [lx, ly] = toLocal(el, x, y);
  if (ly < -tol || ly > layout.height + tol) return null;
  for (let i = 1; i < layout.colX.length; i++) {
    if (Math.abs(lx - layout.colX[i]) <= tol) return i;
  }
  return null;
}
