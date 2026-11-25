/**
 * Styles that can be changed after something is made: one patch applied to whatever is
 * selected, each kind of thing taking the parts that mean something for it.
 */

import { isLineKind } from './shapeGeometry';
import { allHave, anyHave, MARK_KEYS, setAll, type MarkKey } from './richText';
import { stickyScale, styleOf, type TextFont } from './text';
import { blocksFor, commonBlock, recolourCallouts, type BlockKind, type CalloutIcon, type CalloutTone } from './blocks';
import type {
  Arrowhead,
  Dash,
  FillStyle,
  PenKind,
  SceneElement,
  StickyElement,
  StickySize,
  TextAlign,
  TextElement,
} from './types';

export interface StylePatch {
  /** Ink, outline and text colour (sticky notes take `noteColor`). */
  color?: string;
  /** A sticky note's paper. */
  noteColor?: string;
  /** Inside a closed shape; null takes the fill away. */
  fill?: string | null;
  fillStyle?: FillStyle;
  dash?: Dash;
  round?: boolean;
  startHead?: Arrowhead;
  endHead?: Arrowhead;
  opacity?: number;
  /** Outline width of shapes, thickness of ink. */
  size?: number;
  /** Which pen ink looks drawn with. */
  pen?: PenKind;
  font?: TextFont;
  /** Text size; for sticky notes, null lets the text shrink to fit again. */
  fontSize?: number | null;
  weight?: number;
  align?: TextAlign;
  valign?: 'top' | 'middle';
  noteSize?: StickySize;
  /** Bold, italic, underline or strikethrough on (or off) the whole text. */
  mark?: { key: MarkKey; on: boolean };
  /** Every paragraph of a text box or note made a list item, to-do, quote or callout, or plain. */
  block?: BlockKind | 'plain';
  /** A new icon or tint for the callouts. */
  callout?: { icon?: CalloutIcon; tone?: CalloutTone };
  /** Lines and arrows: straight, or right-angled. */
  route?: 'straight' | 'elbow';
  /** The line tool only: whether its ends attach to what they are drawn on. Selected things ignore it. */
  connect?: boolean;
}

/** Sticky note sizes, before the note's own scale. */
export const STICKY_PRESETS: Record<StickySize, { w: number; h: number }> = {
  S: { w: 128, h: 128 },
  M: { w: 168, h: 168 },
  L: { w: 224, h: 224 },
  wide: { w: 300, h: 168 },
};

/** Which preset a note is, if any. */
export function stickyPreset(el: StickyElement): StickySize | undefined {
  const k = stickyScale(el);
  return (Object.keys(STICKY_PRESETS) as StickySize[]).find(
    (s) => Math.abs(STICKY_PRESETS[s].w * k - el.w) < 0.5 && Math.abs(STICKY_PRESETS[s].h * k - el.h) < 0.5,
  );
}

const roundable = (el: SceneElement) =>
  (el.type === 'shape' && !isLineKind(el.kind) && el.kind !== 'ellipse') || el.type === 'image';

/**
 * An element with the patch applied to it, or the element itself if none of the patch
 * means anything for it. Text sizes are not re-measured here: the caller fits the box.
 */
export function applyStyle(el: SceneElement, p: StylePatch): SceneElement {
  const next: Record<string, unknown> = { ...el };
  const set = (key: string, value: unknown) => {
    if (value === undefined) return;
    if (value === null) delete next[key];
    else next[key] = value;
  };
  if (p.opacity !== undefined) set('opacity', p.opacity >= 1 ? null : Math.max(0, p.opacity));
  switch (el.type) {
    case 'stroke':
      set('color', p.color);
      set('size', p.size);
      if (p.pen && el.pen !== 'highlighter' && p.pen !== 'highlighter') set('pen', p.pen);
      break;
    case 'shape': {
      set('color', p.color);
      set('size', p.size);
      set('dash', p.dash === 'solid' ? null : p.dash);
      if (isLineKind(el.kind)) {
        set('startHead', p.startHead);
        set('endHead', p.endHead);
        set('route', p.route === 'straight' ? null : p.route);
      } else {
        set('fill', p.fill);
        set('fillStyle', p.fillStyle);
        if (roundable(el)) set('round', p.round === false ? null : p.round);
      }
      break;
    }
    case 'text':
      if (p.mark) set('marks', setAll(el.text, el.marks, p.mark.key, p.mark.on) ?? null);
      if (p.block) set('blocks', blocksFor(el.text, el.blocks, p.block) ?? null);
      if (p.callout) set('blocks', recolourCallouts(el.text, el.blocks, p.callout) ?? null);
      set('color', p.color);
      set('font', p.font);
      set('weight', p.weight);
      if (p.fontSize) set('fontSize', p.fontSize);
      set('align', p.align === 'left' ? null : p.align);
      break;
    case 'sticky': {
      if (p.mark) set('marks', setAll(el.text, el.marks, p.mark.key, p.mark.on) ?? null);
      if (p.block) set('blocks', blocksFor(el.text, el.blocks, p.block) ?? null);
      if (p.callout) set('blocks', recolourCallouts(el.text, el.blocks, p.callout) ?? null);
      set('color', p.noteColor);
      set('font', p.font);
      set('weight', p.weight);
      if (p.fontSize !== undefined) set('fontSize', p.fontSize);
      set('align', p.align === 'left' ? null : p.align);
      set('valign', p.valign === 'top' ? null : p.valign);
      if (p.noteSize) {
        const k = stickyScale(el);
        const size = STICKY_PRESETS[p.noteSize];
        next.scale = k;
        next.w = size.w * k;
        next.h = size.h * k;
      }
      break;
    }
    case 'table':
      set('color', p.color);
      set('font', p.font);
      if (p.fontSize) set('fontSize', p.fontSize);
      break;
    case 'image':
      if (p.round !== undefined) set('round', p.round ? true : null);
      break;
  }
  const changed =
    Object.keys(next).length !== Object.keys(el).length ||
    Object.entries(next).some(([k, v]) => (el as unknown as Record<string, unknown>)[k] !== v);
  return changed ? (next as unknown as SceneElement) : el;
}

/** A value is set only when everything it applies to shares it. */
export interface SelectionStyle {
  /** Which kinds of thing are selected. */
  types: SceneElement['type'][];
  /** Which shapes. */
  shapes: string[];
  color?: string;
  noteColor?: string;
  /** null: shared "no fill". */
  fill?: string | null;
  fillStyle?: FillStyle;
  dash?: Dash;
  round?: boolean;
  startHead?: Arrowhead;
  endHead?: Arrowhead;
  opacity?: number;
  size?: number;
  pen?: PenKind;
  font?: TextFont;
  fontSize?: number;
  /** Sticky notes: their set size, or null when they all shrink to fit. */
  noteFontSize?: number | null;
  weight?: number;
  align?: TextAlign;
  valign?: 'top' | 'middle';
  noteSize?: StickySize;
  /** Each style: true if all the text has it, false if none does, absent if some. */
  marks: Partial<Record<MarkKey, boolean>>;
  /** The paragraph kind all the text shares: null when it is all plain, absent when it differs. */
  block?: BlockKind | null;
  calloutIcon?: CalloutIcon;
  calloutTone?: CalloutTone;
  route?: 'straight' | 'elbow';
}

function sameValue<T>(values: T[]): T | undefined {
  return values.length > 0 && values.every((v) => v === values[0]) ? values[0] : undefined;
}

/** What a selection has in common, so its options can show their current values. */
export function selectionStyle(els: readonly SceneElement[]): SelectionStyle {
  const shapes = els.filter((el) => el.type === 'shape');
  const closed = shapes.filter((el) => !isLineKind(el.kind));
  const lines = shapes.filter((el) => isLineKind(el.kind));
  const stickies = els.filter((el): el is StickyElement => el.type === 'sticky');
  const boxes = els.filter((el): el is TextElement => el.type === 'text');
  const texts = els.filter((el) => el.type === 'text' || el.type === 'sticky' || el.type === 'table');
  const lined = els.filter((el) => el.type === 'stroke' || el.type === 'shape');
  const heads = lines.map(
    (el) => [el.startHead ?? 'none', el.endHead ?? (el.kind === 'arrow' ? 'arrow' : 'none')] as const,
  );
  const fill = sameValue(closed.map((el) => el.fill ?? null));
  const paragraphs = commonBlock([...boxes, ...stickies]);
  return {
    types: [...new Set(els.map((el) => el.type))],
    shapes: [...new Set(shapes.map((el) => el.kind))],
    color: sameValue(
      els.flatMap((el) => (el.type === 'image' || el.type === 'sticky' || el.type === 'frame' ? [] : [el.color])),
    ),
    noteColor: sameValue(stickies.map((el) => el.color)),
    fill,
    fillStyle: sameValue(closed.filter((el) => el.fill).map((el) => el.fillStyle ?? 'solid')),
    dash: sameValue(shapes.map((el) => el.dash ?? 'solid')),
    round: sameValue(
      [...closed.filter((el) => el.kind !== 'ellipse'), ...els.filter((el) => el.type === 'image')].map(
        (el) => !!el.round,
      ),
    ),
    startHead: sameValue(heads.map((h) => h[0])),
    endHead: sameValue(heads.map((h) => h[1])),
    route: sameValue(lines.map((el) => el.route ?? 'straight')),
    opacity: sameValue(els.map((el) => el.opacity ?? 1)),
    size: sameValue(lined.map((el) => el.size)),
    pen: sameValue(els.flatMap((el) => (el.type === 'stroke' ? [el.pen] : []))),
    font: sameValue(texts.map((el) => styleOf(el).font)),
    fontSize: sameValue(boxes.map((el) => el.fontSize)),
    noteFontSize: sameValue(stickies.map((el) => el.fontSize ?? null)),
    weight: sameValue([...boxes, ...stickies].map((el) => styleOf(el).weight)),
    align: sameValue([...boxes, ...stickies].map((el) => el.align ?? 'left')),
    valign: sameValue(stickies.map((el) => el.valign ?? 'top')),
    noteSize: sameValue(stickies.map((el) => stickyPreset(el))),
    block: boxes.length + stickies.length ? paragraphs.kind : undefined,
    calloutIcon: paragraphs.icon,
    calloutTone: paragraphs.tone,
    marks: Object.fromEntries(
      MARK_KEYS.map((k) => {
        const written = [...boxes, ...stickies].filter((el) => el.text.length > 0);
        if (written.length === 0) return [k, undefined];
        if (written.every((el) => allHave(el.text, el.marks, k))) return [k, true];
        if (!written.some((el) => anyHave(el.text, el.marks, k))) return [k, false];
        return [k, undefined];
      }),
    ),
  };
}

/** The style of one thing, to paste onto others ("copy style"). */
export function styleFrom(el: SceneElement): StylePatch {
  const s = selectionStyle([el]);
  const p: StylePatch = { opacity: s.opacity };
  if (el.type === 'sticky')
    Object.assign(p, {
      noteColor: s.noteColor,
      font: s.font,
      weight: s.weight,
      align: s.align,
      valign: s.valign,
      fontSize: el.fontSize ?? null,
    });
  else if (el.type === 'image') p.round = !!el.round;
  else {
    p.color = s.color;
    if (el.type === 'shape')
      Object.assign(p, {
        size: el.size,
        dash: s.dash,
        fill: s.fill,
        fillStyle: el.fillStyle,
        round: s.round,
        startHead: s.startHead,
        endHead: s.endHead,
      });
    if (el.type === 'stroke') Object.assign(p, { size: el.size });
    if (el.type === 'text') Object.assign(p, { font: s.font, weight: s.weight, align: s.align });
    if (el.type === 'table') Object.assign(p, { font: s.font });
  }
  return p;
}
