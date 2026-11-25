/**
 * Per-word styles in text: bold, italic, underline and strikethrough. The text itself
 * stays a plain string (so search, export, letters and old notes are unchanged); marks
 * say which stretches of it carry which styles.
 */

import { wrapText, type Measure, type TextStyle } from './textWrap';
import { MAX_LEVEL, normalizeBlocks, type Block } from './blockTypes';

export type MarkKey = 'b' | 'i' | 'u' | 's';
export const MARK_KEYS: MarkKey[] = ['b', 'i', 'u', 's'];

/** A stretch of text, [start, end), and the styles on it. */
export interface TextMark {
  start: number;
  end: number;
  b?: true;
  i?: true;
  u?: true;
  s?: true;
}

const BIT: Record<MarkKey, number> = { b: 1, i: 2, u: 4, s: 8 };

export const hasFlag = (flags: number, key: MarkKey) => (flags & BIT[key]) !== 0;

/** One number per character: which styles it has. */
export function flagsOf(length: number, marks: readonly TextMark[] | undefined): Uint8Array {
  const flags = new Uint8Array(length);
  for (const m of marks ?? []) {
    let bits = 0;
    for (const k of MARK_KEYS) if (m[k]) bits |= BIT[k];
    for (let i = Math.max(0, m.start); i < Math.min(length, m.end); i++) flags[i] |= bits;
  }
  return flags;
}

/** The fewest marks that say the same as the flags. */
export function marksFromFlags(flags: Uint8Array): TextMark[] {
  const out: TextMark[] = [];
  let i = 0;
  while (i < flags.length) {
    const f = flags[i];
    let j = i + 1;
    while (j < flags.length && flags[j] === f) j++;
    if (f) {
      const m: TextMark = { start: i, end: j };
      for (const k of MARK_KEYS) if (f & BIT[k]) m[k] = true;
      out.push(m);
    }
    i = j;
  }
  return out;
}

/** Marks tidied: within the text, merged, none empty. Undefined when there are none. */
export function normalizeMarks(length: number, marks: readonly TextMark[] | undefined): TextMark[] | undefined {
  const out = marksFromFlags(flagsOf(length, marks));
  return out.length ? out : undefined;
}

/** Whether every character carries a style (false for empty text). */
export function allHave(text: string, marks: readonly TextMark[] | undefined, key: MarkKey): boolean {
  if (!text.length) return false;
  const flags = flagsOf(text.length, marks);
  return flags.every((f) => (f & BIT[key]) !== 0);
}

/** Whether any character carries a style. */
export function anyHave(text: string, marks: readonly TextMark[] | undefined, key: MarkKey): boolean {
  return flagsOf(text.length, marks).some((f) => (f & BIT[key]) !== 0);
}

/** The whole text with a style put on (or taken off) every character. */
export function setAll(
  text: string,
  marks: readonly TextMark[] | undefined,
  key: MarkKey,
  on: boolean,
): TextMark[] | undefined {
  const flags = flagsOf(text.length, marks);
  for (let i = 0; i < flags.length; i++) flags[i] = on ? flags[i] | BIT[key] : flags[i] & ~BIT[key];
  return normalizeMarks(text.length, marksFromFlags(flags));
}

/** How a piece of text with these styles is drawn, from the text's own style. */
export function pieceStyle(base: TextStyle, flags: number): TextStyle {
  if (!flags) return base;
  return {
    ...base,
    weight: hasFlag(flags, 'b') ? (base.weight >= 600 ? 900 : 700) : base.weight,
    italic: hasFlag(flags, 'i') || base.italic,
  };
}

/** A run of text on a line, all in one style, `x` from the line's start. */
export interface RichPiece {
  text: string;
  x: number;
  w: number;
  flags: number;
}

export interface RichLine {
  pieces: RichPiece[];
  /** The line's width. */
  w: number;
  /** The line as plain text. */
  text: string;
}

/**
 * Lay out styled text in lines: one per line typed, and wrapped within `maxWidth` when
 * given, breaking between words (or inside a word too long for a line). Each line is a
 * row of pieces, one for each change of style.
 */
export function layoutRich(
  text: string,
  marks: readonly TextMark[] | undefined,
  fontSize: number,
  measure: Measure,
  base: TextStyle,
  maxWidth?: number,
): RichLine[] {
  if (!marks || marks.length === 0) {
    // Plain text: measured exactly as it always was.
    const lines = maxWidth ? wrapText(text, maxWidth, fontSize, measure, base) : text.split('\n');
    return lines.map((line) => {
      const w = line ? measure(line, fontSize, base) : 0;
      return { pieces: line ? [{ text: line, x: 0, w, flags: 0 }] : [], w, text: line };
    });
  }

  const flags = flagsOf(text.length, marks);
  const width = (s: string, f: number) => measure(s, fontSize, pieceStyle(base, f));
  /** Pieces for characters [a, b) of the text. */
  const piecesOf = (a: number, b: number): RichPiece[] => {
    const out: RichPiece[] = [];
    let i = a;
    while (i < b) {
      let j = i + 1;
      while (j < b && flags[j] === flags[i]) j++;
      const t = text.slice(i, j);
      out.push({ text: t, x: 0, w: width(t, flags[i]), flags: flags[i] });
      i = j;
    }
    return out;
  };
  const sum = (ps: RichPiece[]) => ps.reduce((n, p) => n + p.w, 0);

  const lines: RichLine[] = [];
  const finish = (ps: RichPiece[]) => {
    // Neighbours in one style become one piece; then each gets its place along the line.
    const merged: RichPiece[] = [];
    for (const p of ps) {
      const last = merged[merged.length - 1];
      if (last && last.flags === p.flags) {
        last.text += p.text;
        last.w = width(last.text, last.flags);
      } else merged.push({ ...p });
    }
    let x = 0;
    for (const p of merged) {
      p.x = x;
      x += p.w;
    }
    lines.push({ pieces: merged, w: x, text: merged.map((p) => p.text).join('') });
  };

  let start = 0;
  for (const para of text.split('\n')) {
    const end = start + para.length;
    if (!maxWidth) {
      finish(piecesOf(start, end));
      start = end + 1;
      continue;
    }
    let line: RichPiece[] = [];
    let lineW = 0;
    let at = start;
    const words = para.split(' ');
    words.forEach((word, k) => {
      const w0 = at;
      const w1 = at + word.length;
      at = w1 + 1;
      const space = line.length > 0 && k > 0 ? piecesOf(w0 - 1, w0) : [];
      const wordPieces = piecesOf(w0, w1);
      const wordW = sum(wordPieces);
      const spaceW = sum(space);
      if (lineW + spaceW + wordW <= maxWidth || (line.length === 0 && wordW <= maxWidth)) {
        line.push(...space, ...wordPieces);
        lineW += spaceW + wordW;
        return;
      }
      if (line.length) finish(line);
      line = [];
      lineW = 0;
      if (wordW <= maxWidth) {
        line.push(...wordPieces);
        lineW = wordW;
        return;
      }
      // Too long for any line: broken character by character.
      for (let i = w0; i < w1; i++) {
        const ch = piecesOf(i, i + 1)[0];
        if (line.length && lineW + ch.w > maxWidth) {
          finish(line);
          line = [];
          lineW = 0;
        }
        line.push(ch);
        lineW += ch.w;
      }
    });
    finish(line);
    start = end + 1;
  }
  return lines;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The text as markup for the editing field: <b>, <i>, <u> and <s> round styled stretches, <br> for new lines. */
export function markupOf(text: string, marks: readonly TextMark[] | undefined): string {
  const flags = flagsOf(text.length, marks);
  let html = '';
  let i = 0;
  while (i < text.length) {
    let j = i + 1;
    while (j < text.length && flags[j] === flags[i] && text[j] !== '\n' && text[i] !== '\n') j++;
    const chunk = text.slice(i, j);
    if (chunk === '\n') {
      html += '<br>';
    } else {
      let inner = escapeHtml(chunk);
      const f = flags[i];
      if (hasFlag(f, 's')) inner = `<s>${inner}</s>`;
      if (hasFlag(f, 'u')) inner = `<u>${inner}</u>`;
      if (hasFlag(f, 'i')) inner = `<i>${inner}</i>`;
      if (hasFlag(f, 'b')) inner = `<b>${inner}</b>`;
      html += inner;
    }
    i = j;
  }
  // A last empty line needs something in it to show.
  if (text.endsWith('\n') || text === '') html += '<br>';
  return html;
}

const BLOCK = new Set([
  'DIV',
  'P',
  'LI',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'TR',
  'BLOCKQUOTE',
  'PRE',
  'ASIDE',
  'FIGURE',
]);

/**
 * Styled text read back out of markup: the editing field as typed into, or HTML pasted
 * from Notion, Docs or a web page. Tags and inline styles both count, and an inline
 * style wins (Docs wraps whole pastes in a <b> that says it is not bold).
 *
 * Paragraph formats come too: list items (nested lists give the level), to-dos (a
 * checkbox in the item, or a leading ☐ or ☑), quotes and callouts.
 */
export function readMarkup(root: Node): {
  text: string;
  marks: TextMark[] | undefined;
  blocks: (Block | null)[] | undefined;
} {
  let text = '';
  const flagList: number[] = [];
  const blocks: (Block | null)[] = [];
  let para = 0;
  const push = (s: string, f: number) => {
    for (const ch of s) if (ch === '\n') para++;
    text += s;
    for (let k = 0; k < s.length; k++) flagList.push(f);
  };
  const newline = () => {
    if (text.length && !text.endsWith('\n')) push('\n', 0);
  };
  /** Lists the walk is inside, innermost last. */
  const lists: ('ul' | 'ol')[] = [];
  /** The list item being read, so a checkbox in it can make it a to-do. */
  let item: Block | null = null;

  const walk = (node: Node, f: number) => {
    if (node.nodeType === 3) {
      push((node.nodeValue ?? '').replace(/\u00a0/g, ' ').replace(/\u200b/g, ''), f);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName;
    if (tag === 'BR') {
      // The very last <br> only holds an empty last line open.
      if (isLastLeaf(root, el)) return;
      push('\n', f);
      return;
    }
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'HEAD') return;
    const cls = typeof el.className === 'string' ? el.className : '';
    // A to-do's tick: an <input type="checkbox">, or Notion's and Docs' own checkboxes.
    const checkbox =
      (tag === 'INPUT' && (el as HTMLInputElement).type === 'checkbox') || /\bcheckbox-(on|off)\b/.test(cls);
    if (checkbox && item) {
      item.kind = 'todo';
      if ((el as HTMLInputElement).checked || el.hasAttribute('checked') || /\bcheckbox-on\b/.test(cls)) {
        item.done = true;
      }
      return;
    }
    let g = f;
    if (tag === 'B' || tag === 'STRONG' || /^H[1-6]$/.test(tag)) g |= BIT.b;
    if (tag === 'I' || tag === 'EM') g |= BIT.i;
    if (tag === 'U' || tag === 'INS') g |= BIT.u;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') g |= BIT.s;
    const st = el.style;
    if (st) {
      const fw = st.fontWeight;
      if (fw) g = fw === 'bold' || fw === 'bolder' || Number(fw) >= 600 ? g | BIT.b : g & ~BIT.b;
      if (st.fontStyle) g = st.fontStyle === 'italic' || st.fontStyle === 'oblique' ? g | BIT.i : g & ~BIT.i;
      const deco = st.textDecorationLine || st.textDecoration;
      if (deco) {
        g = deco.includes('underline') ? g | BIT.u : g;
        g = deco.includes('line-through') ? g | BIT.s : g;
      }
    }
    const block = BLOCK.has(tag);
    if (block) newline();

    // What the paragraphs that start inside this element are.
    let own: Block | null = null;
    if (tag === 'LI') {
      const kind = lists[lists.length - 1] === 'ol' ? 'number' : 'bullet';
      own = { kind, level: Math.min(MAX_LEVEL, Math.max(0, lists.length - 1)) };
      const role = el.getAttribute('role');
      if (role === 'checkbox' || el.hasAttribute('aria-checked')) {
        own.kind = 'todo';
        if (el.getAttribute('aria-checked') === 'true') own.done = true;
      }
    } else if (tag === 'BLOCKQUOTE') {
      own = { kind: 'quote' };
    } else if (tag === 'ASIDE' || /\bcallout\b/.test(cls)) {
      own = { kind: 'callout' };
    } else if (el.dataset?.k) {
      // Glassnote's own typing field.
      own = { kind: el.dataset.k as Block['kind'] };
      if (el.dataset.l) own.level = Number(el.dataset.l);
      if (el.dataset.done !== undefined) own.done = true;
    }
    const first = para;
    const outerItem = item;
    if (tag === 'UL' || tag === 'OL') lists.push(tag === 'UL' ? 'ul' : 'ol');
    if (tag === 'LI') item = own;
    if (own) blocks[first] = own;
    for (const child of Array.from(el.childNodes)) walk(child, g);
    if (tag === 'UL' || tag === 'OL') lists.pop();
    if (tag === 'LI') item = outerItem;
    // A quote or callout covers every paragraph in it that has no format of its own.
    if (own && (own.kind === 'quote' || own.kind === 'callout')) {
      // A paragraph inside it may already have ended the line: that next one is not in it.
      const last = text.endsWith('\n') ? para - 1 : para;
      for (let k = first; k <= last; k++) blocks[k] ??= { ...own };
    }
    if (block) newline();
  };
  for (const child of Array.from(root.childNodes)) walk(child, 0);
  // Blocks leave a newline after the last one; it is not part of the text.
  while (text.endsWith('\n') && flagList.length && root.lastChild && isBlockEnd(root)) {
    text = text.slice(0, -1);
    flagList.pop();
    break;
  }

  // A paragraph starting "☐ " or "☑ " is a to-do; the box itself is not text.
  const lines = text.split('\n');
  let at = 0;
  const cut: number[] = [];
  lines.forEach((line, i) => {
    const m = /^([☐☑☒])\s?/.exec(line);
    if (m) {
      const b = blocks[i];
      blocks[i] = { kind: 'todo', level: b?.level, ...(m[1] !== '☐' ? { done: true as const } : {}) };
      for (let k = 0; k < m[0].length; k++) cut.push(at + k);
    }
    at += line.length + 1;
  });
  if (cut.length) {
    const gone = new Set(cut);
    text = [...text].filter((_, k) => !gone.has(k)).join('');
    const kept = flagList.filter((_, k) => !gone.has(k));
    flagList.length = 0;
    flagList.push(...kept);
  }
  const filled = Array.from({ length: text.split('\n').length }, (_, k) => blocks[k] ?? null);
  return {
    text,
    marks: normalizeMarks(text.length, marksFromFlags(Uint8Array.from(flagList))),
    blocks: normalizeBlocks(text, filled),
  };
}

function isBlockEnd(root: Node): boolean {
  let last = root.lastChild;
  while (last && last.nodeType === 3 && !(last.nodeValue ?? '').length) last = last.previousSibling;
  return !!last && last.nodeType === 1 && BLOCK.has((last as HTMLElement).tagName);
}

/** Whether a node is the last thing in the field, with nothing but empty text after it. */
function isLastLeaf(root: Node, node: Node): boolean {
  let n: Node | null = node;
  while (n && n !== root) {
    let next = n.nextSibling;
    while (next && next.nodeType === 3 && !(next.nodeValue ?? '').length) next = next.nextSibling;
    if (next) return false;
    n = n.parentNode;
  }
  return true;
}
