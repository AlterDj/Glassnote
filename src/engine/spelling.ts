/**
 * The engine's side of the spelling and grammar check: putting a correction into styled
 * text, and lighting problems in the field being typed in. The checking itself happens
 * outside the engine (features/spelling), which hands back where the problems are.
 */

import { flagsOf, marksFromFlags, normalizeMarks, type TextMark } from './richText';

/** Characters [start, end) of styled text replaced; the new text takes the style of what it replaces. */
export function replaceRange(
  text: string,
  marks: readonly TextMark[] | undefined,
  start: number,
  end: number,
  replacement: string,
): { text: string; marks: TextMark[] | undefined } {
  const next = text.slice(0, start) + replacement + text.slice(end);
  if (!marks?.length) return { text: next, marks: undefined };
  const flags = flagsOf(text.length, marks);
  const style = flags[start] ?? (start > 0 ? flags[start - 1] : 0);
  const out = new Uint8Array(next.length);
  out.set(flags.subarray(0, start), 0);
  out.fill(style, start, start + replacement.length);
  out.set(flags.subarray(end), start + replacement.length);
  return { text: next, marks: normalizeMarks(next.length, marksFromFlags(out)) };
}

/** Where a character of the text sits in the field: its text node and offset there. */
function pointAt(field: HTMLElement, offset: number): { node: Text; at: number } | null {
  const paras = Array.from(field.children) as HTMLElement[];
  let left = offset;
  for (const para of paras) {
    const walker = document.createTreeWalker(para, NodeFilter.SHOW_TEXT);
    let last: { node: Text; at: number } | null = null;
    for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
      // The zero-width space holding an empty paragraph open is not part of the text.
      const data = n.data;
      let i = 0;
      for (; i < data.length; i++) {
        if (data[i] === '​') continue;
        if (left === 0) return { node: n, at: i };
        left--;
      }
      last = { node: n, at: i };
    }
    if (left === 0 && last) return last;
    // The line break between paragraphs.
    left--;
    if (left < 0) return last;
  }
  return null;
}

/** A DOM range over characters [start, end) of a field's text, one paragraph per <div>. */
export function fieldRange(field: HTMLElement, start: number, end: number): Range | null {
  const a = pointAt(field, start);
  const b = pointAt(field, end);
  if (!a || !b) return null;
  const r = document.createRange();
  r.setStart(a.node, a.at);
  r.setEnd(b.node, b.at);
  return r;
}

/** Whether a point lies in a four-cornered rectangle (turned or not). */
export function inQuad(q: readonly number[], x: number, y: number): boolean {
  let sign = 0;
  for (let i = 0; i < 8; i += 2) {
    const ax = q[i];
    const ay = q[i + 1];
    const bx = q[(i + 2) % 8];
    const by = q[(i + 3) % 8];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross === 0) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}

type HighlightRegistry = { set(name: string, h: unknown): void; delete(name: string): void };
const registry = (): HighlightRegistry | null =>
  (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS?.highlights ?? null;
const HighlightCtor = (): (new (...r: Range[]) => unknown) | null =>
  (globalThis as { Highlight?: new (...r: Range[]) => unknown }).Highlight ?? null;

/** The names the field's styles underline (see blockField.ts). */
export const HIGHLIGHT = { spelling: 'gn-spelling', grammar: 'gn-grammar' } as const;

/**
 * Light problems in the field being typed in, where the browser can (the CSS Custom
 * Highlight API); elsewhere they show once typing ends. Null clears them.
 */
export function highlightField(
  field: HTMLElement | null,
  problems: readonly { start: number; end: number; kind: 'spelling' | 'grammar' }[],
): void {
  const reg = registry();
  const Ctor = HighlightCtor();
  if (!reg || !Ctor) return;
  for (const kind of ['spelling', 'grammar'] as const) {
    const ranges = field
      ? problems
          .filter((p) => p.kind === kind)
          .map((p) => fieldRange(field, p.start, p.end))
          .filter((r): r is Range => !!r)
      : [];
    if (ranges.length) reg.set(HIGHLIGHT[kind], new Ctor(...ranges));
    else reg.delete(HIGHLIGHT[kind]);
  }
}
