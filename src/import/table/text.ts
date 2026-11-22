/**
 * Tables from text: CSV (comma, semicolon or tab, as Excel and Sheets write them), and
 * Markdown pipe tables (as Notion exports them).
 */

import type { TableData } from '../../engine/engine';
import type { TableCell } from '../../engine/types';

/** The separator a CSV most likely uses: the one that splits its first lines evenly. */
export function sniffDelimiter(text: string): ',' | ';' | '\t' {
  const lines = text
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .slice(0, 8);
  let best: ',' | ';' | '\t' = ',';
  let bestScore = 0;
  for (const sep of ['\t', ';', ','] as const) {
    const counts = lines.map((l) => {
      // Separators inside quotes don't count.
      let n = 0;
      let quoted = false;
      for (const ch of l) {
        if (ch === '"') quoted = !quoted;
        else if (ch === sep && !quoted) n++;
      }
      return n;
    });
    const min = Math.min(...counts);
    const even = counts.every((c) => c === counts[0]);
    const score = min > 0 ? min + (even ? 100 : 0) : 0;
    if (score > bestScore) {
      best = sep;
      bestScore = score;
    }
  }
  return best;
}

/** RFC 4180 CSV: quoted fields, quotes doubled inside them, new lines inside quotes. */
export function parseDelimited(text: string, sep: string = sniffDelimiter(text)): string[][] {
  const src = text.replace(/^﻿/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === '') quoted = true;
    else if (ch === sep) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  // Blank lines at the end are not rows.
  while (rows.length && rows[rows.length - 1].every((c) => c === '')) rows.pop();
  return rows;
}

/** A first row of short words, and nothing but numbers below some of them, is a header. */
export function looksLikeHeader(rows: string[][]): boolean {
  if (rows.length < 2) return false;
  const first = rows[0];
  if (!first.every((c) => c.trim() !== '' && !/^[-+]?[\d.,\s%€$]+$/.test(c))) return false;
  if (new Set(first.map((c) => c.trim().toLowerCase())).size !== first.length) return false;
  return first.every((c) => c.length <= 40);
}

export function csvToTable(text: string, sep?: string): TableData {
  const rows = parseDelimited(text, sep);
  return { rows: rows.map((r) => r.map((text): TableCell => ({ text }))), header: looksLikeHeader(rows) };
}

/** A cell of Markdown: **bold**, [text](link), <br> and escaped pipes. */
function markdownCell(raw: string): TableCell {
  let text = raw
    .trim()
    .replace(/\\\|/g, '|')
    .replace(/<br\s*\/?>/gi, '\n');
  const cell: TableCell = { text };
  const bold = text.match(/^(\*\*|__)([\s\S]+)\1$/);
  if (bold) {
    cell.bold = true;
    text = bold[2];
  }
  const link = text.match(/^\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)$/);
  if (link) {
    text = link[1];
    cell.href = link[2];
  }
  // Inline marks that are left: keep the words, drop the marks.
  cell.text = text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
  return cell;
}

function splitPipes(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  if (s.endsWith('|') && !s.endsWith('\\|')) s = s.slice(0, -1);
  const out: string[] = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '\\' && s[i + 1] === '|') {
      cur += '\\|';
      i++;
    } else if (s[i] === '|') {
      out.push(cur);
      cur = '';
    } else cur += s[i];
  }
  out.push(cur);
  return out;
}

const SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

/** The first Markdown pipe table in some text, or null. */
export function markdownToTable(text: string): TableData | null {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i + 1 < lines.length; i++) {
    if (!lines[i].includes('|') || !SEPARATOR.test(lines[i + 1])) continue;
    const head = splitPipes(lines[i]);
    const body: string[][] = [];
    for (let j = i + 2; j < lines.length && lines[j].includes('|') && lines[j].trim(); j++)
      body.push(splitPipes(lines[j]));
    const width = Math.max(head.length, ...body.map((r) => r.length));
    const pad = (r: string[]) => Array.from({ length: width }, (_, k) => markdownCell(r[k] ?? ''));
    // A header row with nothing in it (as written for headerless tables) is dropped.
    const emptyHead = head.every((c) => !c.trim());
    const rows = emptyHead ? body.map(pad) : [pad(head), ...body.map(pad)];
    return { rows, header: !emptyHead };
  }
  return null;
}

/** Plain text that is a table: tab-separated lines, or a Markdown table. */
export function plainTextToTable(text: string): TableData | null {
  const md = markdownToTable(text);
  if (md) return md;
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  if (!lines.some((l) => l.includes('\t'))) return null;
  const rows = parseDelimited(text, '\t');
  if (rows.length < 1 || Math.max(...rows.map((r) => r.length)) < 2) return null;
  return { rows: rows.map((r) => r.map((text): TableCell => ({ text }))), header: looksLikeHeader(rows) };
}
