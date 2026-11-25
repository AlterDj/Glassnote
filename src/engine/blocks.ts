/**
 * Paragraph formats in text boxes and notes: bulleted and numbered lists, to-dos, quotes
 * and callouts. The text stays a plain string with a line per paragraph; `blocks` says
 * what each paragraph is, one entry per paragraph (null for plain). Text written before
 * blocks existed has none, and lays out exactly as it always did.
 */

import { layoutRich, type RichLine, type TextMark } from './richText';
import { LINE_HEIGHT, type Measure, type TextStyle } from './textWrap';
import {
  CALLOUT_ICONS,
  isList,
  MAX_LEVEL,
  normalizeBlocks,
  type Block,
  type BlockKind,
  type CalloutIcon,
  type CalloutTone,
} from './blockTypes';

export {
  BLOCK_KINDS,
  CALLOUT_ICONS,
  CALLOUT_TONES,
  MAX_LEVEL,
  normalizeBlocks,
  tidyBlock,
  type Block,
  type BlockKind,
  type CalloutIcon,
  type CalloutTone,
} from './blockTypes';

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
/** Where each marker sits in its gutter, in em from the start of its level: a bullet's middle, a number's start, a to-do box's left. */
export const BULLET_X = 0.5;
export const NUMBER_X = 0.15;
export const TODO_X = 0.2;
/** A quote bar's left, and how far a callout's icon sits left of its slot's middle, in em. */
export const QUOTE_BAR_X = 0.12;
export const ICON_NUDGE = 0.15;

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

/**
 * What each paragraph's list marker says: a bullet by level, a number counting per level
 * (starting again after anything else at that level), or null. The typing field and the
 * canvas both use this, so they always agree.
 */
export function markerLabels(blocks: readonly (Block | null)[], count: number): (string | null)[] {
  const counters = [0, 0, 0, 0];
  const out: (string | null)[] = [];
  for (let i = 0; i < count; i++) {
    const b = blocks[i] ?? null;
    const kind = b?.kind;
    const level = isList(kind) ? Math.min(MAX_LEVEL, b?.level ?? 0) : 0;
    if (kind === 'number') {
      counters[level]++;
      for (let k = level + 1; k < counters.length; k++) counters[k] = 0;
      out.push(`${counters[level]}.`);
    } else if (isList(kind)) {
      for (let k = level; k < counters.length; k++) counters[k] = 0;
      out.push(kind === 'bullet' ? BULLETS[level % BULLETS.length] : null);
    } else {
      counters.fill(0);
      out.push(null);
    }
  }
  return out;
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
  const paras = text.split('\n');
  const labels = markerLabels(blocks, paras.length);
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
          iconX: pad + (BLOCK_EM.calloutIcon * em) / 2 - ICON_NUDGE * em,
          iconY: y + pad + lh / 2,
        };
        callouts.push(box);
        open = { kind, tone, y, box };
        y += pad;
      } else {
        bars.push({ x: QUOTE_BAR_X * em, y, w: BLOCK_EM.quoteBar * em, h: 0 });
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
    if (kind === 'bullet') markers.push({ kind, x: mx + BULLET_X * em, y: my, glyph: labels[i]! });
    else if (kind === 'number') markers.push({ kind, x: mx + NUMBER_X * em, y: my, text: labels[i]! });
    else if (kind === 'todo')
      markers.push({ kind, x: mx + TODO_X * em, y: my, size: BLOCK_EM.todo * em, done, paragraph: i });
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

/**
 * Plain text with Markdown list prefixes ("- ", "* ", "1. ", "- [ ] ", "- [x] ", "> ")
 * as paragraph formats, the prefixes taken off. Two spaces of indent are a level.
 */
export function markdownText(text: string): { text: string; blocks: (Block | null)[] | undefined } {
  const blocks: (Block | null)[] = [];
  const lines = text.split('\n').map((line) => {
    const m = /^( *)(?:([-*•]) \[( |x|X)\] |([-*•]) |(\d{1,3})[.)] |> ?)(.*)$/.exec(line);
    if (!m) {
      blocks.push(null);
      return line;
    }
    const level = Math.min(3, Math.floor(m[1].length / 2));
    if (m[2]) blocks.push({ kind: 'todo', level, ...(m[3].trim() ? { done: true as const } : {}) });
    else if (m[4]) blocks.push({ kind: 'bullet', level });
    else if (m[5]) blocks.push({ kind: 'number', level });
    else blocks.push({ kind: 'quote' });
    return m[6];
  });
  const out = lines.join('\n');
  return { text: out, blocks: normalizeBlocks(out, blocks) };
}

/**
 * Text with its paragraph formats as Markdown, for other apps: "- " bullets, "1. "
 * numbers, "- [ ] " and "- [x] " to-dos, "> " quotes and callouts (with their icon),
 * two spaces of indent per level. Plain text comes back as it is.
 */
export function blocksText(text: string, blocks: readonly (Block | null)[] | undefined): string {
  if (!blocks?.some(Boolean)) return text;
  const labels = markerLabels(blocks, text.split('\n').length);
  let calloutOpen = false;
  return text
    .split('\n')
    .map((line, i) => {
      const b = blocks[i] ?? null;
      const indent = '  '.repeat(isList(b?.kind) ? (b?.level ?? 0) : 0);
      const startsCallout = b?.kind === 'callout' && !calloutOpen;
      calloutOpen = b?.kind === 'callout';
      switch (b?.kind) {
        case 'bullet':
          return `${indent}- ${line}`;
        case 'number':
          return `${indent}${labels[i]} ${line}`;
        case 'todo':
          return `${indent}- [${b.done ? 'x' : ' '}] ${line}`;
        case 'quote':
          return `> ${line}`;
        case 'callout':
          return startsCallout ? `> ${b.icon ?? CALLOUT_ICONS[0]} ${line}` : `> ${line}`;
        default:
          return line;
      }
    })
    .join('\n');
}

/**
 * Every paragraph of a text made one kind (or plain): what the options panel does to a
 * whole text box or note. List items keep their levels and to-dos their ticks; a callout
 * keeps the icon and tint of one already in the text.
 */
export function blocksFor(
  text: string,
  blocks: readonly (Block | null)[] | undefined,
  kind: BlockKind | 'plain',
): (Block | null)[] | undefined {
  if (kind === 'plain') return undefined;
  const callout = blocks?.find((b) => b?.kind === 'callout');
  const out = text.split('\n').map((_, i) => {
    const was = blocks?.[i] ?? null;
    return { kind, level: was?.level, done: was?.done, icon: callout?.icon, tone: callout?.tone } as Block;
  });
  return normalizeBlocks(text, out);
}

/** A new icon or tint for every callout in a text. */
export function recolourCallouts(
  text: string,
  blocks: readonly (Block | null)[] | undefined,
  patch: { icon?: CalloutIcon; tone?: CalloutTone },
): (Block | null)[] | undefined {
  if (!blocks) return undefined;
  return normalizeBlocks(
    text,
    blocks.map((b) => (b?.kind === 'callout' ? { ...b, ...patch } : b)),
  );
}

/** The kind every paragraph of these texts shares: null when all are plain, undefined when they differ. */
export function commonBlock(texts: readonly { text: string; blocks?: (Block | null)[] }[]): {
  kind: BlockKind | null | undefined;
  icon?: CalloutIcon;
  tone?: CalloutTone;
} {
  const kinds = new Set<BlockKind | null>();
  const icons = new Set<CalloutIcon>();
  const tones = new Set<CalloutTone>();
  for (const t of texts) {
    t.text.split('\n').forEach((_, i) => {
      const b = t.blocks?.[i] ?? null;
      kinds.add(b?.kind ?? null);
      if (b?.kind === 'callout') {
        icons.add(b.icon ?? CALLOUT_ICONS[0]);
        tones.add(b.tone ?? 'yellow');
      }
    });
  }
  const kind = kinds.size === 1 ? [...kinds][0] : kinds.size === 0 ? null : undefined;
  return {
    kind,
    icon: icons.size === 1 ? [...icons][0] : undefined,
    tone: tones.size === 1 ? [...tones][0] : undefined,
  };
}
