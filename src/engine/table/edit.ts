/**
 * Changing a table: rows, columns, cells and widths, and turning it into text for other
 * apps. Every change returns a new table plus how old row and column numbers map onto
 * the new ones, so handwriting in cells can follow its cell.
 */

import type { TableCell, TableElement } from '../types';
import { MIN_COL } from './layout';

export interface TableChange {
  table: TableElement;
  /** Where an old row went; null if it was deleted. */
  row(r: number): number | null;
  col(c: number): number | null;
}

const same = (n: number) => n;
const blank = (): TableCell => ({ text: '' });

/**
 * The box (cx, cy, w, h) is left as it was: the engine refits it to the new contents,
 * keeping the top-left corner where it was, which it can only do from the old box.
 */
function change(table: TableElement, row = same as TableChange['row'], col = same as TableChange['col']): TableChange {
  return { table, row, col };
}

/** A copy of the table with a cell's text (and only that) changed. */
export function setCellText(t: TableElement, r: number, c: number, text: string): TableChange {
  const rows = t.rows.map((row, i) => (i === r ? row.map((cell, j) => (j === c ? { ...cell, text } : cell)) : row));
  return change({ ...t, rows });
}

/** A new empty row before row `at` (at = rows.length adds one at the end). */
export function insertRow(t: TableElement, at: number): TableChange {
  const width = t.colWidths.length;
  const rows = [...t.rows.slice(0, at), Array.from({ length: width }, blank), ...t.rows.slice(at)];
  const inkRows = t.inkRows ? [...t.inkRows.slice(0, at), 0, ...t.inkRows.slice(at)] : undefined;
  return change({ ...t, rows, inkRows }, (r) => (r >= at ? r + 1 : r));
}

/** A new empty column before column `at`, as wide as its neighbour. */
export function insertCol(t: TableElement, at: number): TableChange {
  const w = t.colWidths[Math.min(at, t.colWidths.length - 1)] ?? 120;
  const colWidths = [...t.colWidths.slice(0, at), w, ...t.colWidths.slice(at)];
  const rows = t.rows.map((row) => [...row.slice(0, at), blank(), ...row.slice(at)]);
  return change({ ...t, rows, colWidths }, same, (c) => (c >= at ? c + 1 : c));
}

/** Remove a row; a table always keeps at least one. */
export function deleteRow(t: TableElement, at: number): TableChange {
  if (t.rows.length <= 1) return change(t);
  const rows = t.rows.filter((_, i) => i !== at);
  const inkRows = t.inkRows?.filter((_, i) => i !== at);
  return change({ ...t, rows, inkRows, header: t.header && at !== 0 }, (r) => (r === at ? null : r > at ? r - 1 : r));
}

/** Remove a column; a table always keeps at least one. */
export function deleteCol(t: TableElement, at: number): TableChange {
  if (t.colWidths.length <= 1) return change(t);
  const colWidths = t.colWidths.filter((_, i) => i !== at);
  const rows = t.rows.map((row) => row.filter((_, j) => j !== at));
  return change({ ...t, rows, colWidths }, same, (c) => (c === at ? null : c > at ? c - 1 : c));
}

/** Set the width of the column left of `border` (1 … cols), never narrower than MIN_COL. */
export function resizeCol(t: TableElement, border: number, width: number): TableChange {
  const i = border - 1;
  const colWidths = t.colWidths.slice();
  colWidths[i] = Math.max(MIN_COL, width);
  return change({ ...t, colWidths });
}

export function toggleHeader(t: TableElement): TableChange {
  return change({ ...t, header: !t.header });
}

// ── Out to other apps ────────────────────────────────────────────────────────

/** Cells as plain text, covered cells empty. */
function texts(t: TableElement): string[][] {
  return t.rows.map((row) => row.map((cell) => cell.text));
}

/** CSV as RFC 4180: quoted where needed, with "" for quotes inside. */
export function toCSV(t: TableElement, sep = ','): string {
  const q = (s: string) => (/[",\n\r;\t]/.test(s) || s !== s.trim() ? `"${s.replace(/"/g, '""')}"` : s);
  return texts(t)
    .map((row) => row.map(q).join(sep))
    .join('\r\n');
}

/** Tab-separated, the plain text that spreadsheets and Notion read as a table. */
export function toTSV(t: TableElement): string {
  return texts(t)
    .map((row) => row.map((s) => (/[\t\n"]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)).join('\t'))
    .join('\n');
}

/** A Markdown pipe table, keeping bold and links. */
export function toMarkdown(t: TableElement): string {
  const cell = (c: TableCell) => {
    let s = c.text.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
    if (c.href && s) s = `[${s}](${c.href})`;
    if (c.bold && s) s = `**${s}**`;
    return s;
  };
  const rows = t.rows.map((row) => `| ${row.map(cell).join(' | ')} |`);
  const rule = `| ${t.colWidths.map(() => '---').join(' | ')} |`;
  if (t.header) return [rows[0], rule, ...rows.slice(1)].join('\n');
  // Markdown needs a header row: an empty one keeps every row as data.
  const empty = `| ${t.colWidths.map(() => ' ').join(' | ')} |`;
  return [empty, rule, ...rows].join('\n');
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** An HTML table, as other apps paste it: header, bold, links and merged cells kept. */
export function toHTML(t: TableElement): string {
  const covered = t.rows.map((row) => row.map(() => false));
  t.rows.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (!cell.span || covered[r][c]) return;
      for (let i = r; i < r + cell.span[0] && i < t.rows.length; i++) {
        for (let j = c; j < c + cell.span[1] && j < row.length; j++) if (i !== r || j !== c) covered[i][j] = true;
      }
    }),
  );
  const body = t.rows
    .map((row, r) => {
      const tag = t.header && r === 0 ? 'th' : 'td';
      const cells = row
        .map((cell, c) => {
          if (covered[r][c]) return '';
          let inner = esc(cell.text).replace(/\r?\n/g, '<br>');
          if (cell.href) inner = `<a href="${esc(cell.href)}">${inner}</a>`;
          if (cell.bold) inner = `<strong>${inner}</strong>`;
          const span =
            (cell.span && cell.span[0] > 1 ? ` rowspan="${cell.span[0]}"` : '') +
            (cell.span && cell.span[1] > 1 ? ` colspan="${cell.span[1]}"` : '');
          return `<${tag}${span}>${inner}</${tag}>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');
  return `<table>${body}</table>`;
}

/** A new table's cells: all empty, with a header row. */
export function emptyTable(rows: number, cols: number): { rows: TableCell[][]; header: boolean } {
  const r = Math.max(1, Math.min(20, Math.round(rows)));
  const c = Math.max(1, Math.min(12, Math.round(cols)));
  return { rows: Array.from({ length: r }, () => Array.from({ length: c }, () => ({ text: '' }))), header: true };
}
