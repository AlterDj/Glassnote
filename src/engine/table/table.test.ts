import { describe, expect, it } from 'vitest';
import type { Measure } from '../text';
import type { TableCell, TableElement } from '../types';
import {
  deleteCol,
  deleteRow,
  insertCol,
  insertRow,
  resizeCol,
  setCellText,
  toCSV,
  toHTML,
  toMarkdown,
  toTSV,
  toggleHeader,
} from './edit';
import { borderAt, cellAt, cellRect, layoutTable, MIN_COL } from './layout';

// Every character is half a font size wide.
const measure: Measure = (text, size) => text.length * size * 0.5;
const cells = (rows: string[][]): TableCell[][] => rows.map((r) => r.map((text) => ({ text })));

function table(rows: string[][], widths = rows[0].map(() => 100)): TableElement {
  const w = widths.reduce((a, b) => a + b, 0);
  return {
    id: 't',
    type: 'table',
    cx: w / 2,
    cy: 50,
    w,
    h: 100,
    rotation: 0,
    rows: cells(rows),
    colWidths: widths,
    header: true,
    fontSize: 10,
    color: 'ink',
  };
}

describe('laying out a table', () => {
  it('wraps long text and grows only its row', () => {
    const t = table([
      ['Name', 'Notes'],
      ['Dhruv', 'a long note that needs several lines here'],
      ['Ana', 'short'],
    ]);
    const L = layoutTable(t, measure);
    expect(L.cells[1][1].lines.length).toBeGreaterThan(1);
    const h = (r: number) => L.rowY[r + 1] - L.rowY[r];
    expect(h(1)).toBeGreaterThan(h(0));
    expect(h(2)).toBe(h(0));
    expect(L.width).toBe(200);
  });

  it('finds the cell under a point, merged cells included', () => {
    const t = table([
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
    ]);
    t.rows[0][0].span = [1, 2];
    const L = layoutTable(t, measure);
    expect(L.cells[0][1].covered).toBe(true);
    // The middle of the first row is the merged cell.
    expect(cellAt(t, L, 150, L.rowY[0] + 2 + t.cy - t.h / 2)).toEqual([0, 0]);
    expect(cellRect(L, 0, 0).w).toBe(200);
    expect(cellAt(t, L, 250, t.cy - t.h / 2 + L.rowY[1] + 2)).toEqual([1, 2]);
    expect(cellAt(t, L, 500, 50)).toBeNull();
  });

  it('finds column borders for dragging', () => {
    const t = table([['a', 'b', 'c']]);
    const L = layoutTable(t, measure);
    expect(borderAt(t, L, 101, t.cy - t.h / 2 + 5, 4)).toBe(1);
    expect(borderAt(t, L, 150, t.cy - t.h / 2 + 5, 4)).toBeNull();
  });

  it('makes room for handwriting in a row', () => {
    const t = { ...table([['a'], ['b']]), inkRows: [0, 80] };
    const L = layoutTable(t, measure);
    expect(L.rowY[2] - L.rowY[1]).toBe(80);
  });
});

describe('changing a table', () => {
  const t = table([
    ['h1', 'h2'],
    ['a', 'b'],
    ['c', 'd'],
  ]);

  it('adds and removes rows and columns, and says where old ones went', () => {
    const r = insertRow(t, 1);
    expect(r.table.rows.length).toBe(4);
    expect(r.table.rows[1].map((c) => c.text)).toEqual(['', '']);
    expect([r.row(0), r.row(1), r.row(2)]).toEqual([0, 2, 3]);

    const c = insertCol(t, 2);
    expect(c.table.colWidths.length).toBe(3);
    expect(c.table.colWidths.reduce((a, b) => a + b, 0)).toBe(300);
    expect(c.table.rows.every((row) => row.length === 3)).toBe(true);

    const d = deleteRow(t, 1);
    expect(d.table.rows.map((row) => row[0].text)).toEqual(['h1', 'c']);
    expect([d.row(0), d.row(1), d.row(2)]).toEqual([0, null, 1]);

    const e = deleteCol(t, 0);
    expect(e.table.rows[0].map((cell) => cell.text)).toEqual(['h2']);
    expect(e.col(0)).toBeNull();
    // Never down to nothing.
    expect(deleteCol(e.table, 0).table.colWidths.length).toBe(1);
  });

  it('edits text, widths and the header', () => {
    expect(setCellText(t, 2, 1, 'Grüße').table.rows[2][1].text).toBe('Grüße');
    expect(t.rows[2][1].text).toBe('d');
    const w = resizeCol(t, 1, 160).table;
    expect(w.colWidths).toEqual([160, 100]);
    expect(w.colWidths.reduce((a, b) => a + b, 0)).toBe(260);
    expect(resizeCol(t, 1, 2).table.colWidths[0]).toBe(MIN_COL);
    expect(toggleHeader(t).table.header).toBe(false);
  });
});

describe('a table out to other apps', () => {
  const t = table([
    ['Name', 'Notes'],
    ['Dhruv', 'says "hi", twice'],
    ['Ana', 'line one\nline two'],
  ]);
  t.rows[1][0] = { text: 'Dhruv', bold: true, href: 'https://example.com/d' };

  it('writes CSV and tab-separated text that spreadsheets read back', () => {
    expect(toCSV(t)).toBe('Name,Notes\r\nDhruv,"says ""hi"", twice"\r\nAna,"line one\nline two"');
    expect(toCSV(t, ';').split('\r\n')[0]).toBe('Name;Notes');
    expect(toTSV(t).split('\n')[0]).toBe('Name\tNotes');
  });

  it('writes Markdown and HTML keeping bold, links and the header', () => {
    const md = toMarkdown(t).split('\n');
    expect(md[0]).toBe('| Name | Notes |');
    expect(md[1]).toBe('| --- | --- |');
    expect(md[2]).toBe('| **[Dhruv](https://example.com/d)** | says "hi", twice |');
    expect(md[3]).toContain('line one<br>line two');
    const html = toHTML(t);
    expect(html).toContain('<th>Name</th>');
    expect(html).toContain('<strong><a href="https://example.com/d">Dhruv</a></strong>');
  });
});

describe('a new table', () => {
  it('is empty, with a header row, at the size asked for', async () => {
    const { emptyTable } = await import('./edit');
    const t = emptyTable(3, 4);
    expect(t.header).toBe(true);
    expect(t.rows).toHaveLength(3);
    expect(t.rows.every((r) => r.length === 4 && r.every((c) => c.text === ''))).toBe(true);
    expect(emptyTable(0, 99).rows[0]).toHaveLength(12);
  });
});
