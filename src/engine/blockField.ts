/**
 * The typing field for text boxes and notes: one <div> per paragraph, its block (list
 * item, to-do, quote, callout) in data attributes, and styles that place markers, bars
 * and callout boxes exactly where the canvas draws them. Table cells keep their simpler
 * field (lines separated by <br>), since cells have no blocks.
 */

import {
  BLOCK_EM,
  BULLET_X,
  CALLOUT_ICONS,
  ICON_NUDGE,
  markerLabels,
  MAX_LEVEL,
  normalizeBlocks,
  NUMBER_X,
  QUOTE_BAR_X,
  TODO_X,
  TONE_FILL,
  type Block,
  type BlockKind,
  type CalloutIcon,
  type CalloutTone,
} from './blocks';
import { markupOf, normalizeMarks, readMarkup, type TextMark } from './richText';
import { LINE_HEIGHT } from './textWrap';

export const FIELD_CLASS = 'gn-field';
const STYLE_ID = 'gn-field-blocks';

const isList = (k: BlockKind | undefined) => k === 'bullet' || k === 'number' || k === 'todo';

/** The few rules the field needs for markers, to-do boxes, quote bars and callout icons. Added once. */
export function ensureFieldStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  const f = `.${FIELD_CLASS} > div`;
  style.textContent = `
${f} { position: relative; }
${f}[data-m]::before { content: attr(data-m); position: absolute; left: var(--mx); top: 0; font-style: normal; font-weight: inherit; text-decoration: none; }
${f}[data-k="bullet"]::before { transform: translateX(-50%); }
${f}[data-k="todo"]::before { content: ''; position: absolute; left: var(--mx); top: var(--bt); width: var(--bs); height: var(--bs); box-sizing: border-box; border: var(--bw) solid var(--gn-ink); border-radius: calc(var(--bs) * 0.22); cursor: pointer; }
${f}[data-k="todo"][data-done]::after { content: ''; position: absolute; left: calc(var(--mx) + var(--bs) * 0.36); top: calc(var(--bt) + var(--bs) * 0.16); width: calc(var(--bs) * 0.24); height: calc(var(--bs) * 0.46); box-sizing: border-box; border: solid var(--gn-ink); border-width: 0 var(--bw) var(--bw) 0; transform: rotate(45deg); }
${f}[data-k="todo"][data-done] { text-decoration: line-through; color: var(--gn-ink-faded); }
${f}[data-k="quote"]::before { content: ''; position: absolute; left: var(--qx); width: var(--qw); top: 0; bottom: 0; background: currentColor; }
::highlight(gn-spelling) { text-decoration: underline wavy rgba(214, 40, 40, 0.9); text-decoration-skip-ink: none; }
::highlight(gn-grammar) { text-decoration: underline wavy rgba(37, 99, 235, 0.9); text-decoration-skip-ink: none; }
${f}[data-k="callout"][data-first]::before { content: attr(data-icon); position: absolute; left: var(--ix); top: var(--iy); transform: translate(-50%, -50%); font-size: var(--is); line-height: 1; font-style: normal; font-weight: 400; text-decoration: none; }
`;
  document.head.appendChild(style);
}

/** The field's markup: a <div> per paragraph, styled words inside, its block in data attributes. */
export function fieldMarkup(
  text: string,
  marks: readonly TextMark[] | undefined,
  blocks: readonly (Block | null)[] | undefined,
): string {
  let at = 0;
  return text
    .split('\n')
    .map((para, i) => {
      const start = at;
      at += para.length + 1;
      const own = (marks ?? [])
        .map((m) => ({
          ...m,
          start: Math.max(m.start, start) - start,
          end: Math.min(m.end, start + para.length) - start,
        }))
        .filter((m) => m.end > m.start);
      const inner = markupOf(para, own.length ? own : undefined);
      return `<div${attrsOf(blocks?.[i] ?? null)}>${inner}</div>`;
    })
    .join('');
}

function attrsOf(b: Block | null): string {
  if (!b) return '';
  let out = ` data-k="${b.kind}"`;
  if (isList(b.kind) && b.level) out += ` data-l="${b.level}"`;
  if (b.kind === 'todo' && b.done) out += ' data-done=""';
  if (b.kind === 'callout') out += ` data-icon="${b.icon ?? CALLOUT_ICONS[0]}" data-tone="${b.tone ?? 'yellow'}"`;
  return out;
}

/** A paragraph's block, read from its attributes. */
export function blockOf(div: HTMLElement): Block | null {
  const kind = div.dataset.k as BlockKind | undefined;
  if (!kind) return null;
  const b: Block = { kind };
  const level = Number(div.dataset.l ?? 0);
  if (isList(kind) && level) b.level = Math.min(MAX_LEVEL, level);
  if (kind === 'todo' && div.dataset.done !== undefined) b.done = true;
  if (kind === 'callout') {
    if (div.dataset.icon) b.icon = div.dataset.icon as CalloutIcon;
    if (div.dataset.tone) b.tone = div.dataset.tone as CalloutTone;
  }
  return b;
}

/** Give a paragraph a block (or make it plain). Its look follows at the next `decorateField`. */
export function setBlock(div: HTMLElement, b: Block | null): void {
  for (const key of ['k', 'l', 'done', 'icon', 'tone', 'm', 'first', 'last']) delete div.dataset[key];
  if (!b) return;
  div.dataset.k = b.kind;
  if (isList(b.kind) && b.level) div.dataset.l = String(b.level);
  if (b.kind === 'todo' && b.done) div.dataset.done = '';
  if (b.kind === 'callout') {
    div.dataset.icon = b.icon ?? CALLOUT_ICONS[0];
    div.dataset.tone = b.tone ?? 'yellow';
  }
}

/**
 * The field's paragraphs. Anything typed or left loose at the top (a browser can leave a
 * bare text node or <br> there) is gathered into a paragraph of its own first.
 */
export function paragraphs(root: HTMLElement): HTMLElement[] {
  let loose: Node[] = [];
  const gather = () => {
    if (!loose.length) return;
    const div = document.createElement('div');
    loose[0].parentNode!.insertBefore(div, loose[0]);
    for (const n of loose) div.appendChild(n);
    loose = [];
  };
  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType === 1 && (node as HTMLElement).tagName === 'DIV') gather();
    else loose.push(node);
  }
  gather();
  if (!root.firstChild) root.innerHTML = '<div><br></div>';
  return Array.from(root.children) as HTMLElement[];
}

/** The text, its marks and its blocks, read back out of the field. */
export function readField(root: HTMLElement): {
  text: string;
  marks: TextMark[] | undefined;
  blocks: (Block | null)[] | undefined;
} {
  const texts: string[] = [];
  const marks: TextMark[] = [];
  const blocks: (Block | null)[] = [];
  let at = 0;
  for (const div of paragraphs(root)) {
    const read = readMarkup(div);
    const block = blockOf(div);
    // A line break inside one paragraph (a paste, say) starts plain paragraphs after it.
    read.text.split('\n').forEach((part, k) => {
      texts.push(part);
      blocks.push(k === 0 ? block : null);
    });
    for (const m of read.marks ?? []) marks.push({ ...m, start: m.start + at, end: m.end + at });
    at += read.text.length + 1;
  }
  const text = texts.join('\n');
  return { text, marks: normalizeMarks(text.length, marks), blocks: normalizeBlocks(text, blocks) };
}

/**
 * Style the paragraphs to match the canvas: indents, marker places and numbers, to-do
 * boxes, quote bars, and callout boxes with their icon on the first paragraph of each.
 * `fontSize` is the size the text is laid out at (a note's may be shrunk to fit).
 */
export function decorateField(
  root: HTMLElement,
  fontSize: number,
  opts: { dark: boolean; ink: string; spare?: number },
): void {
  const em = fontSize;
  const lh = fontSize * LINE_HEIGHT;
  const pad = BLOCK_EM.calloutPad * em;
  root.style.setProperty('--gn-ink', opts.ink);
  root.style.setProperty('--gn-ink-faded', `color-mix(in srgb, ${opts.ink} 50%, transparent)`);
  const divs = paragraphs(root);
  const blocks = divs.map(blockOf);
  const labels = markerLabels(blocks, blocks.length);
  divs.forEach((div, i) => {
    const b = blocks[i];
    const kind = b?.kind;
    const s = div.style;
    const prev = blocks[i - 1];
    const next = blocks[i + 1];
    const sameCallout = (o: Block | null | undefined) =>
      o?.kind === 'callout' && (o.tone ?? 'yellow') === (b?.tone ?? 'yellow');
    const level = isList(kind) ? Math.min(MAX_LEVEL, b?.level ?? 0) : 0;
    let left = 0;
    let right = 0;
    let top = 0;
    let bottom = 0;
    s.background = '';
    s.borderRadius = '';
    s.marginRight = '';
    delete div.dataset.m;
    delete div.dataset.first;
    delete div.dataset.last;
    if (isList(kind)) {
      left = (level + 1) * BLOCK_EM.list * em;
      const mx = level * BLOCK_EM.list * em;
      if (kind === 'todo') {
        const size = BLOCK_EM.todo * em;
        s.setProperty('--mx', `${mx + TODO_X * em}px`);
        s.setProperty('--bs', `${size}px`);
        s.setProperty('--bt', `${(lh - size) / 2}px`);
        s.setProperty('--bw', `${Math.max(1, fontSize * 0.075)}px`);
      } else {
        div.dataset.m = labels[i] ?? '';
        s.setProperty('--mx', `${mx + (kind === 'bullet' ? BULLET_X : NUMBER_X) * em}px`);
      }
    } else if (kind === 'quote') {
      left = BLOCK_EM.quote * em;
      s.setProperty('--qx', `${QUOTE_BAR_X * em}px`);
      s.setProperty('--qw', `${BLOCK_EM.quoteBar * em}px`);
    } else if (kind === 'callout') {
      const first = !sameCallout(prev);
      const last = !sameCallout(next);
      left = pad + BLOCK_EM.calloutIcon * em;
      right = pad;
      top = first ? pad : 0;
      bottom = last ? pad : 0;
      const r = BLOCK_EM.calloutRadius * em;
      s.background = TONE_FILL[b?.tone ?? 'yellow'][opts.dark ? 'dark' : 'light'];
      s.borderRadius = `${first ? r : 0}px ${first ? r : 0}px ${last ? r : 0}px ${last ? r : 0}px`;
      if (opts.spare) s.marginRight = `${opts.spare}px`;
      if (first) {
        div.dataset.first = '';
        s.setProperty('--ix', `${pad + (BLOCK_EM.calloutIcon * em) / 2 - ICON_NUDGE * em}px`);
        s.setProperty('--iy', `${pad + lh / 2}px`);
        s.setProperty('--is', `${fontSize * 0.95}px`);
      }
      if (last) div.dataset.last = '';
    }
    s.paddingLeft = left ? `${left}px` : '';
    s.paddingRight = right ? `${right}px` : '';
    s.paddingTop = top ? `${top}px` : '';
    s.paddingBottom = bottom ? `${bottom}px` : '';
  });
}

/** The paragraph a node is in, if it is in the field. */
export function paragraphAt(root: HTMLElement, node: Node | null, offset = 0): HTMLElement | null {
  if (!node) return null;
  if (node === root) {
    const child = root.childNodes[Math.min(offset, root.childNodes.length - 1)];
    return child && child.nodeType === 1 ? (child as HTMLElement) : null;
  }
  let n: Node | null = node;
  while (n && n.parentNode !== root) n = n.parentNode;
  return n && n.nodeType === 1 ? (n as HTMLElement) : null;
}

/** The paragraphs the selection touches (or the caret's), in order. */
export function selectedParagraphs(root: HTMLElement): HTMLElement[] {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  const a = paragraphAt(root, range.startContainer, range.startOffset);
  const b = paragraphAt(root, range.endContainer, range.endOffset);
  if (!a) return [];
  const divs = paragraphs(root);
  const i = divs.indexOf(a);
  const j = b ? divs.indexOf(b) : i;
  return divs.slice(Math.min(i, j), Math.max(i, j) + 1);
}

/** How many characters of a paragraph come before a collapsed caret in it; null if the caret is elsewhere. */
export function caretOffset(div: HTMLElement): number | null {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || !sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!div.contains(range.startContainer) && range.startContainer !== div) return null;
  const before = document.createRange();
  before.selectNodeContents(div);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().length;
}

/** Whether a paragraph has no text. */
export const isEmptyParagraph = (div: HTMLElement) => !(div.textContent ?? '').replace(/​/g, '').length;

/**
 * The block a Markdown prefix typed at the start of a plain paragraph asks for, when a
 * space follows it: "-", "*" or "•" a bullet, "1." a numbered item, "[]" a to-do
 * ("[x]" a ticked one), ">" a quote.
 */
export function markdownBlock(prefix: string): Block | null {
  if (prefix === '-' || prefix === '*' || prefix === '•') return { kind: 'bullet' };
  if (/^\d{1,3}[.)]$/.test(prefix)) return { kind: 'number' };
  if (prefix === '[]' || prefix === '[ ]') return { kind: 'todo' };
  if (prefix === '[x]' || prefix === '[X]') return { kind: 'todo', done: true };
  if (prefix === '>') return { kind: 'quote' };
  return null;
}

/** Put a collapsed caret `offset` characters into the field's paragraph `index`. */
export function placeCaret(root: HTMLElement, index: number, offset: number): void {
  const divs = paragraphs(root);
  const div = divs[Math.max(0, Math.min(index, divs.length - 1))];
  const range = document.createRange();
  let left = offset;
  const walker = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  let placed = false;
  while (node) {
    const len = node.nodeValue?.length ?? 0;
    if (left <= len) {
      range.setStart(node, left);
      placed = true;
      break;
    }
    left -= len;
    node = walker.nextNode();
  }
  if (placed) {
    range.collapse(true);
  } else {
    // Past the end (or an empty paragraph): at its end, or its start when it holds only a <br>.
    range.selectNodeContents(div);
    range.collapse(isEmptyParagraph(div));
  }
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}
