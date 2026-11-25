import type { PageSetup } from './pageSetup';
import type { TextFont } from './text';
import type { TextMark } from './richText';
import type { Block } from './blocks';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type PenKind = 'fountain' | 'fineliner' | 'pencil' | 'marker' | 'highlighter';
export type ShapeKind = 'rect' | 'diamond' | 'ellipse' | 'triangle' | 'line' | 'arrow';

/** How an outline is drawn. */
export type Dash = 'solid' | 'dashed' | 'dotted';
/** What a line has at its ends. */
export type Arrowhead = 'none' | 'arrow' | 'triangle' | 'dot' | 'bar';
export type TextAlign = 'left' | 'center' | 'right';
/** A solid fill, or a see-through tint of the colour. */
export type FillStyle = 'solid' | 'soft';

interface ElementBase {
  id: string;
  /** Locked elements stay put: the lasso skips them and they cannot be moved. */
  locked?: boolean;
  /** How see-through it is, 0–1. Absent means fully there. */
  opacity?: number;
  /** The groups it is in, innermost first: picked and moved with the rest of them. */
  groupIds?: string[];
}

/** A rectangle described by its centre, size and rotation (radians, about the centre). */
export interface Box {
  cx: number;
  cy: number;
  w: number;
  h: number;
  rotation: number;
}

export interface StrokeElement extends ElementBase {
  type: 'stroke';
  pen: PenKind;
  /** '#rrggbb', or 'ink' for the colour that contrasts with the paper. */
  color: string;
  /** Nominal line diameter in world units (CSS px at 100 % zoom). */
  size: number;
  /** Flat [x, y, pressure, x, y, pressure, …] in world units; pressure is 0–1. */
  points: number[];
  /** Written inside a table cell: it moves with the cell and grows its row. */
  anchor?: { table: string; row: number; col: number };
}

/**
 * Outlined shape inside its box. A line or arrow runs along the box's local x axis
 * (h is 0) and points towards +x. A triangle has its base on the bottom edge.
 */
export interface ShapeElement extends ElementBase, Box {
  type: 'shape';
  kind: ShapeKind;
  color: string;
  /** Outline width in world units. */
  size: number;
  /** Triangles only: where the top corner sits along the top edge, 0–1. Default 0.5. */
  apex?: number;
  /** The colour inside a closed shape; absent means none. */
  fill?: string;
  fillStyle?: FillStyle;
  dash?: Dash;
  /** Rounded corners (boxes, diamonds and triangles). */
  round?: boolean;
  /** Lines and arrows: their ends. Absent: an arrow has a head at its end, a line none. */
  startHead?: Arrowhead;
  endHead?: Arrowhead;
  /** Lines and arrows: right-angled from end to end, instead of straight. */
  route?: 'elbow';
  /** Lines and arrows: what each end is attached to, so it follows when that thing moves. */
  start?: Attach;
  end?: Attach;
}

/** A side of a box, or which way a line leaves its end: up, right, down or left. */
export type Side = 'top' | 'right' | 'bottom' | 'left';

/**
 * A connector's end attached to something: which side of it, and which way the line
 * leaves that side on the page (the side turned with the thing, to the nearest of the
 * four). The end itself stays stored as part of the line, so it draws without the thing.
 */
export interface Attach {
  id: string;
  side: Side;
  exit: Side;
}

/** Typed text. The box always fits the text exactly. */
export interface TextElement extends ElementBase, Box {
  type: 'text';
  text: string;
  color: string;
  fontSize: number;
  /** Absent on text written before fonts could be chosen: Sans. */
  font?: TextFont;
  /** Absent means the original 450. */
  weight?: number;
  align?: TextAlign;
  /** A set width the text wraps within; absent, the box fits the text's longest line. */
  width?: number;
  /** Bold, italic, underlined or struck-through stretches of the text. */
  marks?: TextMark[];
  /** What each paragraph is (a list item, to-do, quote or callout), or null for plain. */
  blocks?: (Block | null)[];
}

/** Sticky note. The text wraps and shrinks to stay inside the note. */
export interface StickyElement extends ElementBase, Box {
  type: 'sticky';
  text: string;
  /** The note's paper colour. */
  color: string;
  /** Absent on notes written before fonts could be chosen: Sans. */
  font?: TextFont;
  weight?: number;
  /**
   * How large its text and padding are drawn, so stretching a note does not blow up its
   * writing. Absent on older notes: the note's width over the standard width.
   */
  scale?: number;
  /** A set text size (before `scale`); absent, the text shrinks to fit. */
  fontSize?: number;
  align?: TextAlign;
  /** Where the text sits up and down: at the top (absent) or in the middle. */
  valign?: 'top' | 'middle';
  marks?: TextMark[];
  blocks?: (Block | null)[];
}

export interface ImageElement extends ElementBase, Box {
  type: 'image';
  assetId: string;
  /** Rounded corners. */
  round?: boolean;
  /** Mirrored across, or upside down. */
  flipX?: boolean;
  flipY?: boolean;
}

/** One cell of a table. Formatting kept from where it came from, so nothing is lost. */
export interface TableCell {
  text: string;
  bold?: boolean;
  /** The cell was a link to this address. */
  href?: string;
  /** Bold, italic, underlined or struck-through stretches of its text. */
  marks?: TextMark[];
  /** A merged cell: how many rows and columns it covers. The cells it covers stay empty. */
  span?: [number, number];
}

/** A table of cells. Row heights follow the cells' contents; only widths are stored. */
export interface TableElement extends ElementBase, Box {
  type: 'table';
  /** Rows of cells; every row has one cell per column. */
  rows: TableCell[][];
  /** Width of each column, in world units; together they make `w`. */
  colWidths: number[];
  /** The first row is a header. */
  header: boolean;
  fontSize: number;
  font?: TextFont;
  color: string;
  /** The table's background (see table/fill.ts); unset is the plain card. */
  fill?: string;
  /** How tall handwriting written in each row needs it to be; kept up to date by the engine. */
  inkRows?: number[];
}

/** A named area on a canvas note; what lies in it moves with it and is cut at its edges. */
export interface FrameElement extends ElementBase, Box {
  type: 'frame';
  name: string;
}

export type BoxElement = ShapeElement | TextElement | StickyElement | ImageElement | TableElement | FrameElement;
export type SceneElement = StrokeElement | BoxElement;

export type PaperPattern = 'blank' | 'dots' | 'ruled' | 'grid';

export interface Paper {
  color: string;
  /** On pages, the pattern is laid out on each page rather than across the canvas. */
  pattern: PaperPattern;
  /** Class mode: the note is a column of pages. Kept, switched off, when back on the canvas. */
  pages?: PageSetup;
}

export type ToolConfig =
  | { type: 'pen'; pen: PenKind; color: string; size: number }
  /** `radius` is in screen px, so the eraser feels the same size at any zoom. */
  | { type: 'eraser'; mode: 'stroke' | 'precise'; radius: number }
  | { type: 'lasso' }
  | { type: 'shape'; kind: ShapeKind; color: string; size: number; style?: ShapeStyle }
  | { type: 'text'; color: string; fontSize: number; font: TextFont; weight: number; align?: TextAlign }
  | {
      type: 'sticky';
      color: string;
      font: TextFont;
      size?: StickySize;
      weight?: number;
      align?: TextAlign;
      fontSize?: number;
    }
  /** Places a new table of this size where the page is tapped. */
  | { type: 'table'; rows: number; cols: number }
  /** Draws a glowing trail that fades away and is never part of the note. */
  | { type: 'laser' }
  /** Drags out a frame (canvas notes only). */
  | { type: 'frame' }
  /** Drags the view with any pointer; nothing is drawn. */
  | { type: 'hand' };

/** How new shapes look, beyond colour and line width. */
export interface ShapeStyle {
  fill?: string;
  fillStyle?: FillStyle;
  dash?: Dash;
  round?: boolean;
  opacity?: number;
  startHead?: Arrowhead;
  endHead?: Arrowhead;
  route?: 'elbow';
  /** Lines and arrows: their ends attach to the things they start and end on. */
  connect?: boolean;
}

export type StickySize = 'S' | 'M' | 'L' | 'wide';

/** Whether a #rrggbb colour reads as dark; decides light or dark glass and default ink. */
export function isDarkColor(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

/** crypto.randomUUID needs HTTPS, and the dev build is opened over plain HTTP on the phone. */
export function newId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += b.toString(36).padStart(2, '0');
  return out;
}
