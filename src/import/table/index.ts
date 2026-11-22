/**
 * Bringing tables in: from a file (CSV, TSV, Markdown, Excel) or from the clipboard
 * (Notion, Docs, Sheets, Excel, web pages). Every source comes out the same shape.
 */

import type { TableData } from '../../engine/engine';
import { htmlToTable } from './html';
import { csvToTable, markdownToTable, plainTextToTable } from './text';
import { xlsxToTable } from './xlsx';

/** The most a table brought in may have; more is left out, and the person told. */
export const TABLE_LIMIT = { rows: 1000, cols: 50 };

export interface ImportedTable extends TableData {
  /** Some rows or columns were left out to stay within TABLE_LIMIT. */
  truncated: boolean;
}

export const TABLE_FILE_TYPES =
  '.csv,.tsv,.txt,.md,.markdown,.xlsx,text/csv,text/tab-separated-values,text/markdown,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function cap(t: TableData): ImportedTable {
  const truncated = t.rows.length > TABLE_LIMIT.rows || t.rows.some((r) => r.length > TABLE_LIMIT.cols);
  const rows = t.rows.slice(0, TABLE_LIMIT.rows).map((r) => r.slice(0, TABLE_LIMIT.cols));
  const width = Math.max(1, ...rows.map((r) => r.length));
  return {
    rows: rows.map((r) => Array.from({ length: width }, (_, c) => r[c] ?? { text: '' })),
    header: t.header,
    truncated,
  };
}

/** Text from a file: UTF-8, or the Windows encoding older Excel versions write. */
function decode(buf: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder('windows-1252').decode(buf);
  }
}

export async function parseTableFile(file: File): Promise<ImportedTable> {
  const name = file.name.toLowerCase();
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 2));
  if (name.endsWith('.xlsx') || (head[0] === 0x50 && head[1] === 0x4b)) {
    return xlsxToTable(buf, TABLE_LIMIT);
  }
  const text = decode(buf);
  if (name.endsWith('.md') || name.endsWith('.markdown')) {
    const md = markdownToTable(text);
    if (!md) throw new Error('No table found in that Markdown file.');
    return cap(md);
  }
  if (name.endsWith('.tsv')) return cap(csvToTable(text, '\t'));
  // A .txt may hold a Markdown table; otherwise it is read as CSV.
  const md = name.endsWith('.txt') ? markdownToTable(text) : null;
  const table = md ?? csvToTable(text);
  if (!table.rows.length) throw new Error('That file has no rows.');
  return cap(table);
}

/** A table in what was copied: a rich HTML table first, then tab-separated or Markdown text. */
export function parseClipboardTable(html: string | undefined, text: string | undefined): ImportedTable | null {
  const fromHtml = html ? htmlToTable(html) : null;
  if (fromHtml && fromHtml.rows.length) return cap(fromHtml);
  const fromText = text ? plainTextToTable(text) : null;
  return fromText ? cap(fromText) : null;
}
