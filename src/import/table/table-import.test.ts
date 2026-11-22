// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { htmlToTable } from './html';
import { parseClipboardTable, parseTableFile } from './index';
import { csvToTable, markdownToTable, parseDelimited, sniffDelimiter } from './text';
import { cellRef, excelDate, xlsxToTable } from './xlsx';

const texts = (t: { rows: { text: string }[][] }) => t.rows.map((r) => r.map((c) => c.text));

describe('CSV and tab-separated text', () => {
  it('reads quotes, doubled quotes and new lines inside a field', () => {
    expect(parseDelimited('a,"b, c","say ""hi"""\r\n1,"two\nlines",3\n', ',')).toEqual([
      ['a', 'b, c', 'say "hi"'],
      ['1', 'two\nlines', '3'],
    ]);
  });

  it('finds the separator, including the semicolons German Excel writes', () => {
    expect(sniffDelimiter('Name;Ort;Preis\nAnna;Köln;3,50\nBen;Bonn;4,20')).toBe(';');
    expect(sniffDelimiter('a\tb\n1\t2')).toBe('\t');
    expect(sniffDelimiter('a,b,c\n1,2,3')).toBe(',');
    const t = csvToTable('﻿Name;Ort;Preis\nAnna;Köln;3,50\n');
    expect(texts(t)).toEqual([
      ['Name', 'Ort', 'Preis'],
      ['Anna', 'Köln', '3,50'],
    ]);
    expect(t.header).toBe(true);
  });

  it('does not take a row of numbers for a header', () => {
    expect(csvToTable('1,2,3\n4,5,6').header).toBe(false);
  });
});

describe('Markdown tables', () => {
  it('reads Notion-style Markdown with bold, links and escaped pipes', () => {
    const t = markdownToTable(
      'Intro text\n\n| Name | Link | Note |\n| --- | :---: | --- |\n| **Marek** | [site](https://example.com) | a \\| b<br>c |\n| Ana | | x |\n\nAfter',
    )!;
    expect(t.header).toBe(true);
    expect(texts(t)).toEqual([
      ['Name', 'Link', 'Note'],
      ['Marek', 'site', 'a | b\nc'],
      ['Ana', '', 'x'],
    ]);
    expect(t.rows[1][0].bold).toBe(true);
    expect(t.rows[1][1].href).toBe('https://example.com');
  });

  it('finds nothing in text without a table', () => {
    expect(markdownToTable('just | some pipes\nno separator')).toBeNull();
  });
});

describe('HTML tables from the clipboard', () => {
  it('reads a Notion table: header row, bold, links, line breaks and ticked boxes', () => {
    const t = htmlToTable(
      '<meta charset="utf-8"><table><thead><tr><th>Task</th><th>Done</th></tr></thead><tbody>' +
        '<tr><td><strong>Write plan</strong></td><td><input type="checkbox" checked></td></tr>' +
        '<tr><td><a href="https://notion.so/x">Read <em>docs</em></a></td><td><input type="checkbox"></td></tr>' +
        '<tr><td>Line one<br>Line two</td><td></td></tr></tbody></table>',
    )!;
    expect(t.header).toBe(true);
    expect(texts(t)).toEqual([
      ['Task', 'Done'],
      ['Write plan', '☑'],
      ['Read docs', '☐'],
      ['Line one\nLine two', ''],
    ]);
    expect(t.rows[1][0].bold).toBe(true);
    expect(t.rows[2][0].href).toBe('https://notion.so/x');
  });

  it('reads a Google Sheets copy: bold by style, merged cells', () => {
    const t = htmlToTable(
      '<google-sheets-html-origin><table><tbody>' +
        '<tr><td style="font-weight:bold">Region</td><td style="font-weight:bold">Q1</td><td style="font-weight:bold">Q2</td></tr>' +
        '<tr><td rowspan="2">North</td><td>10</td><td>12</td></tr>' +
        '<tr><td>11</td><td>13</td></tr>' +
        '<tr><td colspan="3">Total: 46</td></tr></tbody></table>',
    )!;
    expect(t.header).toBe(true);
    expect(t.rows[1][0]).toMatchObject({ text: 'North', span: [2, 1] });
    expect(texts(t)[2]).toEqual(['', '11', '13']);
    expect(t.rows[3][0]).toMatchObject({ text: 'Total: 46', span: [1, 3] });
    expect(t.rows.every((r) => r.length === 3)).toBe(true);
  });

  it('prefers the rich table on the clipboard, and falls back to tab-separated text', () => {
    const rich = parseClipboardTable('<table><tr><td>a</td><td>b</td></tr></table>', 'a\tb')!;
    expect(texts(rich)).toEqual([['a', 'b']]);
    const plain = parseClipboardTable(undefined, 'Name\tAge\nAna\t31\n')!;
    expect(texts(plain)).toEqual([
      ['Name', 'Age'],
      ['Ana', '31'],
    ]);
    expect(plain.header).toBe(true);
    expect(parseClipboardTable('<p>no table</p>', 'just words')).toBeNull();
  });
});

// ── A small .xlsx, built here so the test needs no file ─────────────────────

async function zip(files: Record<string, string>): Promise<ArrayBuffer> {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  let deflate = false;
  for (const [name, content] of Object.entries(files)) {
    const raw = enc.encode(content);
    // Every other entry deflated, so both ways of storing are read.
    deflate = !deflate;
    const data = deflate
      ? new Uint8Array(
          await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer(),
        )
      : raw;
    const nameBytes = enc.encode(name);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, deflate ? 8 : 0, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, nameBytes.length, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    const dir = new DataView(new ArrayBuffer(46));
    dir.setUint32(0, 0x02014b50, true);
    dir.setUint16(10, deflate ? 8 : 0, true);
    dir.setUint32(20, data.length, true);
    dir.setUint32(24, raw.length, true);
    dir.setUint16(28, nameBytes.length, true);
    dir.setUint32(42, offset, true);
    central.push(new Uint8Array(dir.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  }
  const dirSize = central.reduce((n, b) => n + b.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, dirSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[]).arrayBuffer();
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const XLSX = {
  'xl/workbook.xml': `<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Plan" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="x"/></Relationships>`,
  'xl/sharedStrings.xml': `<sst ${NS}><si><t>Item</t></si><si><t>Due</t></si><si><r><t>Grüße </t></r><r><t>senden</t></r></si><si><t>Merged note</t></si></sst>`,
  'xl/styles.xml': `<styleSheet ${NS}><numFmts><numFmt numFmtId="164" formatCode="dd.mm.yyyy"/></numFmts><fonts><font/><font><b/></font></fonts><cellXfs><xf numFmtId="0" fontId="0"/><xf numFmtId="0" fontId="1"/><xf numFmtId="164" fontId="0"/></cellXfs></styleSheet>`,
  'xl/worksheets/sheet1.xml':
    `<worksheet ${NS}><sheetData>` +
    `<row r="1"><c r="A1" t="s" s="1"><v>0</v></c><c r="B1" t="s" s="1"><v>1</v></c><c r="C1" t="s" s="1"><v>0</v></c></row>` +
    `<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" s="2"><v>45612</v></c><c r="C2"><v>3.5</v></c></row>` +
    `<row r="3"><c r="A3" t="s"><v>3</v></c><c r="C3" t="b"><v>1</v></c></row>` +
    `</sheetData><mergeCells count="1"><mergeCell ref="A3:B3"/></mergeCells></worksheet>`,
};

describe('Excel files', () => {
  it('reads text, dates, numbers, booleans, bold headers and merged cells', async () => {
    const t = await xlsxToTable(await zip(XLSX));
    expect(t.header).toBe(true);
    expect(texts(t)).toEqual([
      ['Item', 'Due', 'Item'],
      ['Grüße senden', '2024-11-16', '3.5'],
      ['Merged note', '', 'TRUE'],
    ]);
    expect(t.rows[2][0].span).toEqual([1, 2]);
    expect(t.truncated).toBe(false);
  });

  it('turns cell names and date numbers into places and dates', () => {
    expect(cellRef('A1')).toEqual([0, 0]);
    expect(cellRef('AB12')).toEqual([11, 27]);
    expect(excelDate(45612)).toBe('2024-11-16');
    expect(excelDate(45612.5)).toBe('2024-11-16 12:00');
  });

  it('opens a picked file of each kind', async () => {
    const csv = await parseTableFile(new File(['a;b\n1;2'], 'list.csv'));
    expect(texts(csv)).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    const md = await parseTableFile(new File(['| x | y |\n|---|---|\n| 1 | 2 |'], 'notes.md'));
    expect(md.header).toBe(true);
    const xl = await parseTableFile(new File([await zip(XLSX)], 'plan.xlsx'));
    expect(xl.rows.length).toBe(3);
    // Older Excel CSVs are not UTF-8.
    const ansi = await parseTableFile(new File([new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65])], 'old.csv'));
    expect(ansi.rows[0][0].text).toBe('Grüße');
  });
});
