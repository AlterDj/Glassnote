/** The engine's own constants, helper types and small functions, shared by its parts. */
import type { FieldHistory } from '../fieldHistory';
import { type Patch } from '../history';
import { looksLikePen } from '../input/pen';
import { type LetterLang } from '../letters/recognize';
import { type Handle } from '../select';
import {
  type Bounds,
  type Box,
  type SceneElement,
  type ShapeElement,
  type ShapeStyle,
  type StickyElement,
  type StrokeElement,
  type TableElement,
  type TextElement,
} from '../types';
import { type SnapTargets } from '../snap';

/** A line of words already turned into letters, for context and for lining up the next. */
export interface LetterLine {
  texts: string[];
  /** The language the last word was read in: the line's language, for close calls. */
  lang: LetterLang | null;
  words: { baseline: number; xHeight: number; minX: number; maxX: number }[];
}

export const newLetterLine = (): LetterLine => ({ texts: [], lang: null, words: [] });

/** While the view moves, the scene is repainted once it rests this long (ms)… */
export const VIEW_SETTLE_MS = 90;

/** …and at least this often during a long, unbroken move (ms). */
export const VIEW_REPAINT_MS = 250;

/** Momentum after a pan: velocity decays with this time constant (ms). */
export const INERTIA_TAU = 325;

export const INERTIA_MIN_SPEED = 0.08;

/** Hold-to-snap: keep the tip within this radius (px) for this long (ms). */
export const HOLD_RADIUS = 6;

export const HOLD_MS = 550;

/** Moving this far (px) after a snap goes back to freehand. */
export const UNSNAP_RADIUS = 16;

/** Long-press to select: no travel beyond a few px for this long (ms). */
export const PRESS_MS = 500;

export const PRESS_SLOP = 8;

/** A lasso shorter than this (px) is a tap. */
/** A turning arrow, the cursor over the rotate handle. */
export const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12a7 7 0 1 1-2.1-5' stroke='white' stroke-width='4'/%3E%3Cpath d='M19 4v4h-4' stroke='white' stroke-width='4'/%3E%3Cpath d='M19 12a7 7 0 1 1-2.1-5' stroke='%231b1b1f' stroke-width='1.8'/%3E%3Cpath d='M19 4v4h-4' stroke='%231b1b1f' stroke-width='1.8'/%3E%3C/svg%3E") 10 10, grab`;

/** Whether one box lies wholly inside another. */
export const within = (a: Bounds, b: Bounds) =>
  a.minX >= b.minX && a.minY >= b.minY && a.maxX <= b.maxX && a.maxY <= b.maxY;

/** How close (screen px) an edge comes before it snaps. */
export const SNAP_PX = 6;

export const TAP_LENGTH = 10;

/** A touch that ends this close (px) to where it began is a tap, however much it trembled. */
export const TAP_SLOP = 14;

export const DOUBLE_TAP_MS = 450;

/** A laser trail stays at full strength this long after the touch lifts, then fades (ms). */
export const LASER_HOLD = 350;

export const LASER_FADE = 1100;

/** Decoded pictures kept in memory; the rest are re-read from storage when next seen. */
export const MAX_DECODED = 14;

export interface LaserTrail {
  points: number[];
  /** When the touch lifted; null while it is still down. */
  endedAt: number | null;
}

export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export interface Transforming {
  mode: Handle;
  startX: number;
  startY: number;
  originals: SceneElement[];
  current: SceneElement[];
  frame0: Box;
  changed: boolean;
  /** Alt-dragging: these are copies, added to the page when the drag ends. */
  added?: Extract<Patch, { op: 'add' }>[];
  /** What a move or a stretch can snap to, and where the moving things began. */
  snap?: SnapTargets;
  bounds0?: Bounds;
}

export interface Editing {
  id: string;
  isNew: boolean;
  original: TextElement | StickyElement | TableElement | null;
  /** The field typed into: editable markup, so words can be bold, italic and so on. */
  field: HTMLDivElement;
  /** In a table: the cell being typed into. */
  cell?: [number, number];
  /** Handwriting in that table as it was, since typing can move it with its rows. */
  inkBefore?: StrokeElement[];
  /** The field's own undo and redo, while it's open. */
  history?: FieldHistory;
}

/** Only active pens report meaningful pressure; touch reports a constant or noise. */
export function realPressure(e: PointerEvent): number | undefined {
  return looksLikePen(e) && e.pressure > 0 && !(e.pointerType !== 'pen' && e.pressure === 0.5) ? e.pressure : undefined;
}

/** A new shape's look from its tool: fill and corners for closed shapes, ends for lines. */
export function shapeLook(kind: ShapeElement['kind'], style: ShapeStyle | undefined): Partial<ShapeElement> {
  if (!style) return {};
  const line = kind === 'line' || kind === 'arrow';
  const out: Partial<ShapeElement> = {};
  if (style.dash && style.dash !== 'solid') out.dash = style.dash;
  if (style.opacity !== undefined && style.opacity < 1) out.opacity = style.opacity;
  if (line) {
    if (style.route === 'elbow') out.route = 'elbow';
    if (style.startHead) out.startHead = style.startHead;
    if (style.endHead && kind === 'line') out.endHead = style.endHead;
  } else {
    if (style.fill) {
      out.fill = style.fill;
      if (style.fillStyle) out.fillStyle = style.fillStyle;
    }
    if (style.round && kind !== 'ellipse') out.round = true;
  }
  return out;
}

/** How near (screen px) a connector's end must come to something to attach to it. */
export const CONNECT_REACH = 28;
