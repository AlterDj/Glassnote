/**
 * Tables copied from Notion, Google Docs and Sheets, Excel or a web page: the clipboard
 * carries them as an HTML table. The header, bold, links, ticked boxes, line breaks and
 * merged cells all come across.
 */

import type { TableData } from '../../engine/engine';
import type { TableCell } from '../../engine/types';

const BLOCKS = new Set(['P', 'DIV', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE']);

function isBold(el: Element): boolean {
  if (el.tagName === 'B' || el.tagName === 'STRONG' || el.tagName === 'TH') return true;
  const weight = (el as HTMLElement).style?.fontWeight;
  return weight === 'bold' || Number(weight) >= 600;
}

/** A cell's text, with line breaks where the source had them, and how it was styled. */
function readCell(td: Element): TableCell {
  let text = '';
  let boldChars = 0;
  let allChars = 0;
  let href: string | undefined;
  const walk = (node: Node, bold: boolean) => {
    if (node.nodeType === 3) {
      const t = (node.textContent ?? '').replace(/\s+/g, ' ');
      text += t;
      const n = t.trim().length;
      allChars += n;
      if (bold) boldChars += n;
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName;
    if (tag === 'STYLE' || tag === 'SCRIPT') return;
    if (tag === 'BR') {
      text += '\n';
      return;
    }
    if (tag === 'INPUT' && (el as HTMLInputElement).type === 'checkbox') {
      text += (el as HTMLInputElement).checked || el.hasAttribute('checked') ? '☑ ' : '☐ ';
      return;
    }
    if (tag === 'A' && !href) href = el.getAttribute('href') ?? undefined;
    const b = bold || isBold(el);
    if (BLOCKS.has(tag) && text && !text.endsWith('\n')) text += '\n';
    for (const child of Array.from(el.childNodes)) walk(child, b);
    if (BLOCKS.has(tag) && !text.endsWith('\n')) text += '\n';
  };
  walk(td, td.tagName === 'TH' ? false : isBold(td));
  const clean = text
    .split('\n')
    .map((l) => l.replace(/ +/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  const cell: TableCell = { text: clean };
  if (allChars > 0 && boldChars === allChars && td.tagName !== 'TH') cell.bold = true;
  if (href && !href.startsWith('javascript:')) cell.href = href;
  return cell;
}

/** The first table in some HTML, or null if there is none. */
export function htmlToTable(html: string): TableData | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const table = doc.querySelector('table');
  if (!table) return null;
  // Rows of this table only, not of tables nested inside its cells.
  const trs = Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table);
  if (!trs.length) return null;

  const grid: (TableCell | null)[][] = [];
  trs.forEach((tr, r) => {
    grid[r] ??= [];
    let c = 0;
    for (const td of Array.from(tr.children).filter((e) => e.tagName === 'TD' || e.tagName === 'TH')) {
      while (grid[r][c] !== undefined) c++;
      const cs = Math.max(1, Number(td.getAttribute('colspan')) || 1);
      const rs = Math.max(1, Number(td.getAttribute('rowspan')) || 1);
      const cell = readCell(td);
      if (cs > 1 || rs > 1) cell.span = [rs, cs];
      for (let i = 0; i < rs; i++) {
        grid[r + i] ??= [];
        for (let j = 0; j < cs; j++) grid[r + i][c + j] = i === 0 && j === 0 ? cell : null;
      }
      c += cs;
    }
  });

  const width = Math.max(...grid.map((row) => row.length));
  const rows = grid.map((row) => Array.from({ length: width }, (_, c) => row[c] ?? { text: '' }));
  const first = trs[0];
  // A header: a <thead>, a row of <th>, or (as Sheets copies it) a bold first row.
  const header =
    first.parentElement?.tagName === 'THEAD' ||
    (Array.from(first.children).length > 0 && Array.from(first.children).every((e) => e.tagName === 'TH')) ||
    (rows.length > 1 && rows[0].some((c) => c.text) && rows[0].every((c) => !c.text || c.bold));
  // A header row is bold already: drop the per-cell flag so it isn't doubled on the way out.
  if (header) rows[0] = rows[0].map(({ bold: _b, ...rest }) => rest);
  return { rows, header };
}
