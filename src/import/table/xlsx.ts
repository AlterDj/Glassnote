/**
 * Excel .xlsx files, read without a library: an .xlsx is a zip of XML files, the browser
 * can inflate zip entries itself (DecompressionStream), and the XML it can parse. Reads
 * the first sheet: text, numbers, dates, bold cells and merged cells.
 */

import type { TableData } from '../../engine/engine';
import type { TableCell } from '../../engine/types';

// ── Zip ──────────────────────────────────────────────────────────────────────

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Every file in a zip, by name. Only stored and deflated entries, which is all Excel writes. */
export async function unzip(buf: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  // The end-of-directory record sits in the last 64 KB.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new Error('This is not an Excel file.');
  const count = view.getUint16(end + 10, true);
  let p = view.getUint32(end + 16, true);
  const files = new Map<string, Uint8Array>();
  const decoder = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) break;
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = decoder.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const raw = bytes.subarray(start, start + size);
    if (method === 0) files.set(name, raw);
    else if (method === 8) files.set(name, await inflate(raw));
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

// ── Sheet ────────────────────────────────────────────────────────────────────

const xml = (bytes: Uint8Array | undefined) =>
  bytes ? new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml') : null;

/** All elements with this local name, whatever namespace prefix the file uses. */
const all = (root: Document | Element | null, name: string): Element[] =>
  root ? Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === name) : [];
const children = (el: Element, name: string): Element[] => Array.from(el.children).filter((e) => e.localName === name);

/** "C12" → column 2 (0-based) and row 11. */
export function cellRef(ref: string): [number, number] {
  const m = ref.match(/^([A-Z]+)(\d+)$/i);
  if (!m) return [0, 0];
  let col = 0;
  for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
  return [Number(m[2]) - 1, col - 1];
}

/** Excel's built-in date and time formats. */
const DATE_FORMATS = new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 45, 46, 47]);

function isDateFormat(code: string): boolean {
  // Quoted text and [colour] tags don't count; d, m, y, h or s left over do.
  const bare = code.replace(/"[^"]*"/g, '').replace(/\[[^\]]*\]/g, '');
  return /[dmyhs]/i.test(bare) && !/^[#0.,%\s]*$/.test(bare);
}

/** An Excel date number as text: 45612 → 2024-11-16 (with the time if it has one). */
export function excelDate(serial: number, date1904 = false): string {
  const days = serial + (date1904 ? 1462 : 0);
  // Excel counts from 1900-01-00 and wrongly includes 29 Feb 1900.
  const ms = Math.round((days - 25569) * 86400000);
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  const secs = Math.round((serial % 1) * 86400);
  if (!secs) return date;
  return `${date} ${pad(Math.floor(secs / 3600))}:${pad(Math.floor((secs % 3600) / 60))}`;
}

export async function xlsxToTable(
  buf: ArrayBuffer,
  limit = { rows: 1000, cols: 50 },
): Promise<TableData & { truncated: boolean }> {
  const files = await unzip(buf);
  const workbook = xml(files.get('xl/workbook.xml'));
  const date1904 = all(workbook, 'workbookPr').some((e) => ['1', 'true'].includes(e.getAttribute('date1904') ?? ''));

  // The first sheet in the workbook's order.
  let sheetPath = 'xl/worksheets/sheet1.xml';
  const firstSheet = all(workbook, 'sheet')[0];
  const rid =
    firstSheet &&
    (firstSheet.getAttribute('r:id') ?? Array.from(firstSheet.attributes).find((a) => a.localName === 'id')?.value);
  if (rid) {
    const rel = all(xml(files.get('xl/_rels/workbook.xml.rels')), 'Relationship').find(
      (r) => r.getAttribute('Id') === rid,
    );
    const target = rel?.getAttribute('Target');
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  const sheet = xml(files.get(sheetPath));
  if (!sheet) throw new Error('This Excel file has no sheet to read.');

  const strings = all(xml(files.get('xl/sharedStrings.xml')), 'si').map((si) =>
    all(si, 't')
      .filter((t) => t.parentElement?.localName !== 'rPh')
      .map((t) => t.textContent ?? '')
      .join(''),
  );

  // Styles: which cells are dates, and which are bold.
  const styles = xml(files.get('xl/styles.xml'));
  const customFormats = new Map(
    all(styles, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']),
  );
  const boldFonts = all(all(styles, 'fonts')[0] ?? null, 'font').map((f) => children(f, 'b').length > 0);
  const xfs = all(all(styles, 'cellXfs')[0] ?? null, 'xf').map((xf) => {
    const fmt = Number(xf.getAttribute('numFmtId') ?? 0);
    const code = customFormats.get(fmt);
    return {
      date: DATE_FORMATS.has(fmt) || (code !== undefined && isDateFormat(code)),
      bold: boldFonts[Number(xf.getAttribute('fontId') ?? 0)] ?? false,
    };
  });

  const grid: TableCell[][] = [];
  let truncated = false;
  let width = 0;
  for (const c of all(sheet, 'c')) {
    const [r, col] = cellRef(c.getAttribute('r') ?? 'A1');
    if (r >= limit.rows || col >= limit.cols) {
      truncated = true;
      continue;
    }
    const type = c.getAttribute('t') ?? 'n';
    const v = children(c, 'v')[0]?.textContent ?? '';
    const style = xfs[Number(c.getAttribute('s') ?? 0)];
    let text = '';
    if (type === 's') text = strings[Number(v)] ?? '';
    else if (type === 'inlineStr')
      text = all(c, 't')
        .map((t) => t.textContent ?? '')
        .join('');
    else if (type === 'b') text = v === '1' ? 'TRUE' : 'FALSE';
    else if (type === 'str' || type === 'e') text = v;
    else if (v !== '') text = style?.date ? excelDate(Number(v), date1904) : v;
    if (!text) continue;
    grid[r] ??= [];
    grid[r][col] = style?.bold ? { text, bold: true } : { text };
    width = Math.max(width, col + 1);
  }

  for (const m of all(sheet, 'mergeCell')) {
    const [a, b] = (m.getAttribute('ref') ?? '').split(':');
    if (!a || !b) continue;
    const [r0, c0] = cellRef(a);
    const [r1, c1] = cellRef(b);
    if (r0 >= limit.rows || c0 >= limit.cols) continue;
    grid[r0] ??= [];
    grid[r0][c0] = { ...(grid[r0][c0] ?? { text: '' }), span: [r1 - r0 + 1, c1 - c0 + 1] };
    width = Math.max(width, Math.min(limit.cols, c1 + 1));
  }

  const height = grid.length;
  const rows = Array.from({ length: height }, (_, r) =>
    Array.from({ length: width }, (_, c) => grid[r]?.[c] ?? { text: '' }),
  );
  // A bold first row over plain rows is a header.
  const header = rows.length > 1 && rows[0].some((c) => c.text) && rows[0].every((c) => !c.text || c.bold);
  if (header) rows[0] = rows[0].map(({ bold: _b, ...rest }) => rest);
  return { rows, header, truncated };
}
