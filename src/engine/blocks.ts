/**
 * Paragraph formats in text boxes and notes: bulleted and numbered lists, to-dos, quotes
 * and callouts. The text stays a plain string with a line per paragraph; `blocks` says
 * what each paragraph is, one entry per paragraph (null for plain). Text written before
 * blocks existed has none, and lays out exactly as it always did.
 */

import { layoutRich, type RichLine, type TextMark } from './richText';
import { LINE_HEIGHT, type Measure, type TextStyle } from './textWrap';

export type BlockKind = 'bullet' | 'number' | 'todo' | 'quote' | 'callout';
export const BLOCK_KINDS: BlockKind[] = ['bullet', 'number', 'todo', 'quote', 'callout'];

export const CALLOUT_ICONS = ['💡', '⚠️', 'ℹ️', '✅', '📌', '❗'] as const;
export type CalloutIcon = (typeof CALLOUT_ICONS)[number];

export type CalloutTone = 'yellow' | 'blue' | 'green' | 'red' | 'grey';
export const CALLOUT_TONES: CalloutTone[] = ['yellow', 'blue', 'green', 'red', 'grey'];

/** What a paragraph is. Absent fields are the defaults: level 0, not done, 💡 on yellow. */
export interface Block {
  kind: BlockKind;
  /** Lists and to-dos: how far in, 0–3. */
  level?: number;
  /** To-dos: ticked. */
  done?: true;
  icon?: CalloutIcon;
  tone?: CalloutTone;
}

export const MAX_LEVEL = 3;
const isList = (k: BlockKind | undefined) => k === 'bullet' || k === 'number' || k === 'todo';

/**
 * A callout's tint over the paper. See-through, so it reads on any paper or note colour;
 * stronger on dark paper, where a faint tint would vanish.
 */
export const TONE_FILL: Record<CalloutTone, { light: string; dark: string }> = {
  yellow: { light: 'rgba(240, 190, 30, 0.2)', dark: 'rgba(255, 205, 70, 0.17)' },
  blue: { light: 'rgba(40, 130, 220, 0.13)', dark: 'rgba(90, 170, 255, 0.17)' },
  green: { light: 'rgba(40, 160, 90, 0.14)', dark: 'rgba(80, 200, 130, 0.16)' },
  red: { light: 'rgba(225, 60, 60, 0.13)', dark: 'rgba(255, 110, 110, 0.17)' },
  grey: { light: 'rgba(20, 22, 34, 0.07)', dark: 'rgba(255, 255, 255, 0.09)' },
};

/** Sizes, as fractions of the font size. The typing field uses the same numbers. */
export const BLOCK_EM = {
  /** Each list level is indented this far; the marker sits in the first such step. */
  list: 1.6,
  /** A quote's text starts this far in; its bar is drawn in that gap. */
  quote: 1.05,
  quoteBar: 0.18,
  /** A callout's padding all round, and the room its icon takes before the text. */
  calloutPad: 0.6,
  calloutIcon: 1.7,
  calloutRadius: 0.45,
  /** A to-do's box. */
  todo: 0.82,
} as const;

/** The blocks tidied for a text: one per paragraph at most, no trailing plain ones. Undefined when none. */
export function normalizeBlocks(
  text: string,
  blocks: readonly (Block | null)[] | undefined,
): (Block | null)[] | undefined {
  if (!blocks?.length) return undefined;
  const count = text.split('\n').length;
  const out = blocks.slice(0, count).map((b) => (b ? tidyBlock(b) : null));
  while (out.length && !out[out.length - 1]) out.pop();
  return out.length ? out : undefined;
}

/** A block with only what it needs: no default values, nothing that does not apply to its kind. */
export function tidyBlock(b: Block): Block {
  const out: Block = { kind: b.kind };
  if (isList(b.kind) && b.level) out.level = Math.max(0, Math.min(MAX_LEVEL, Math.round(b.level)));
  if (b.kind === 'todo' && b.done) out.done = true;
  if (b.kind === 'callout') {
    if (b.icon && b.icon !== CALLOUT_ICONS[0]) out.icon = b.icon;
    if (b.tone && b.tone !== 'yellow') out.tone = b.tone;
  }
  return out;
}

/** A laid-out line: where its content starts, the room it aligns within, and where it sits. */
export interface BlockLine extends RichLine {
  x: number;
  y: number;
  room: number;
  /** The paragraph it belongs to. */
  para: number;
  /** A ticked to-do: drawn faded. */
  faded?: boolean;
}

export type BlockMarker =
  | { kind: 'bullet'; x: number; y: number; glyph: string }
  | { kind: 'number'; x: number; y: number; text: string }
  | { kind: 'todo'; x: number; y: number; size: number; done: boolean; paragraph: number };

export interface QuoteBar {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalloutBox {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  tone: CalloutTone;
  icon: CalloutIcon;
  /** The icon's middle. */
  iconX: number;
  iconY: number;
}

export interface BlockLayout {
  lines: BlockLine[];
  markers: BlockMarker[];
  bars: QuoteBar[];
  callouts: CalloutBox[];
  /** The widest line (with its indent and any callout padding), and the height of it all. */
  w: number;
  h: number;
}

const BULLETS = ['•', '◦', '▪'];

/** The marks that fall in [start, end), moved to start at 0. */
function sliceMarks(marks: readonly TextMark[] | undefined, start: number, end: number): TextMark[] | undefined {
  if (!marks?.length) return undefined;
  const out: TextMark[] = [];
  for (const m of marks) {
    const a = Math.max(m.start, start);
    const b = Math.min(m.end, end);
    if (b > a) out.push({ ...m, start: a - start, end: b - start });
  }
  return out.length ? out : undefined;
}

/** Plain lines, one under another: how text without blocks (and table cells) is laid out. */
export function stackLines(rich: RichLine[], fontSize: number, room?: number): BlockLayout {
  const lh = fontSize * LINE_HEIGHT;
  const w = rich.reduce((m, l) => Math.max(m, l.w), 0);
  return {
    lines: rich.map((l, i) => ({ ...l, x: 0, y: i * lh, room: room ?? w, para: 0 })),
    markers: [],
    bars: [],
    callouts: [],
    w,
    h: Math.max(1, rich.length) * lh,
  };
}

/**
 * Text laid out with its paragraph formats: each paragraph wrapped within `maxWidth` less
 * its indent, list markers and numbers in the gutter, quote bars, and callouts as boxes
 * round their paragraphs (neighbours of one tint share a box). With no blocks this is
 * exactly the plain layout.
 */
export function layoutBlocks(
  text: string,
  marks: readonly TextMark[] | undefined,
  blocks: readonly (Block | null)[] | undefined,
  fontSize: number,
  measure: Measure,
  base: TextStyle,
  maxWidth?: number,
): BlockLayout {
  if (!blocks?.some(Boolean)) {
    return stackLines(layoutRich(text, marks, fontSize, measure, base, maxWidth), fontSize, maxWidth);
  }
  const em = fontSize;
  const lh = fontSize * LINE_HEIGHT;
  const pad = BLOCK_EM.calloutPad * em;
  const lines: BlockLine[] = [];
  const markers: BlockMarker[] = [];
  const bars: QuoteBar[] = [];
  const callouts: CalloutBox[] = [];
  const counters = [0, 0, 0, 0];
  const paras = text.split('\n');
  let y = 0;
  let at = 0;
  let w = 0;
  /** The callout or quote being drawn round consecutive paragraphs. */
  let open: { kind: 'callout' | 'quote'; tone?: CalloutTone; y: number; box?: CalloutBox } | null = null;
  const closeOpen = () => {
    if (!open) return;
    if (open.kind === 'callout' && open.box) {
      y += pad;
      open.box.h = y - open.box.y;
    } else if (open.kind === 'quote') {
      bars[bars.length - 1].h = y - open.y;
    }
    open = null;
  };

  paras.forEach((para, i) => {
    const start = at;
    at += para.length + 1;
    const b = blocks[i] ?? null;
    const kind = b?.kind;
    const level = isList(kind) ? Math.min(MAX_LEVEL, b?.level ?? 0) : 0;

    // A run of quotes, or of callouts in one tint, is one bar or one box.
    const tone = kind === 'callout' ? (b?.tone ?? 'yellow') : undefined;
    if (open && (open.kind !== kind || open.tone !== tone)) closeOpen();
    if (!open && (kind === 'callout' || kind === 'quote')) {
      if (kind === 'callout') {
        const box: CalloutBox = {
          x: 0,
          y,
          w: 0,
          h: 0,
          r: BLOCK_EM.calloutRadius * em,
          tone: tone!,
          icon: b?.icon ?? CALLOUT_ICONS[0],
          iconX: pad + (BLOCK_EM.calloutIcon * em) / 2 - em * 0.15,
          iconY: y + pad + lh / 2,
        };
        callouts.push(box);
        open = { kind, tone, y, box };
        y += pad;
      } else {
        bars.push({ x: em * 0.12, y, w: BLOCK_EM.quoteBar * em, h: 0 });
        open = { kind: 'quote', y };
      }
    }

    // Where the text starts, and how much room is left to its right.
    let x = 0;
    let right = 0;
    if (isList(kind)) x = (level + 1) * BLOCK_EM.list * em;
    else if (kind === 'quote') x = BLOCK_EM.quote * em;
    else if (kind === 'callout') {
      x = pad + BLOCK_EM.calloutIcon * em;
      right = pad;
    }

    // Numbers count per level and start again after anything else at that level.
    if (kind === 'number') {
      counters[level]++;
      for (let k = level + 1; k < counters.length; k++) counters[k] = 0;
    } else if (isList(kind)) {
      for (let k = level; k < counters.length; k++) counters[k] = 0;
    } else {
      counters.fill(0);
    }

    const done = kind === 'todo' && !!b?.done;
    let paraMarks = sliceMarks(marks, start, start + para.length);
    if (done && para.length) {
      // A ticked to-do is struck through all along.
      paraMarks = [...(paraMarks ?? []), { start: 0, end: para.length, s: true }];
    }
    const room = maxWidth !== undefined ? Math.max(em, maxWidth - x - right) : undefined;
    const rich = layoutRich(para, paraMarks, fontSize, measure, base, room);
    const first = y;
    for (const l of rich.length ? rich : [{ pieces: [], w: 0, text: '' }]) {
      lines.push({ ...l, x, y, room: room ?? 0, para: i, ...(done ? { faded: true } : {}) });
      w = Math.max(w, x + l.w + right);
      y += lh;
    }

    const mx = level * BLOCK_EM.list * em;
    const my = first + lh / 2;
    if (kind === 'bullet') markers.push({ kind, x: mx + em * 0.5, y: my, glyph: BULLETS[level % BULLETS.length] });
    else if (kind === 'number') markers.push({ kind, x: mx + em * 0.15, y: my, text: `${counters[level]}.` });
    else if (kind === 'todo')
      markers.push({ kind, x: mx + em * 0.2, y: my, size: BLOCK_EM.todo * em, done, paragraph: i });
  });
  closeOpen();

  // Without a set width the box is as wide as its widest line; boxes and room follow it.
  const width = maxWidth ?? w;
  for (const c of callouts) c.w = width;
  if (maxWidth === undefined) {
    for (const l of lines) l.room = Math.max(0, width - l.x - (blocks[l.para]?.kind === 'callout' ? pad : 0));
  }
  return { lines, markers, bars, callouts, w: Math.max(width, w), h: Math.max(y, lh) };
}
