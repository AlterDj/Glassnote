import type { PageSetup } from './pageSetup';
import type { TextFont } from './text';

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type PenKind = 'fountain' | 'fineliner' | 'pencil' | 'marker' | 'highlighter';
export type ShapeKind = 'rect' | 'ellipse' | 'triangle' | 'line' | 'arrow';

interface ElementBase {
  id: string;
  /** Locked elements stay put: the lasso skips them and they cannot be moved. */
  locked?: boolean;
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
}

/** Sticky note. The text wraps and shrinks to stay inside the note. */
export interface StickyElement extends ElementBase, Box {
  type: 'sticky';
  text: string;
  /** The note's paper colour. */
  color: string;
  /** Absent on notes written before fonts could be chosen: Sans. */
  font?: TextFont;
}

export interface ImageElement extends ElementBase, Box {
  type: 'image';
  assetId: string;
}

/** One cell of a table. Formatting kept from where it came from, so nothing is lost. */
export interface TableCell {
  text: string;
  bold?: boolean;
  /** The cell was a link to this address. */
  href?: string;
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

export type BoxElement = ShapeElement | TextElement | StickyElement | ImageElement | TableElement;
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
  | { type: 'shape'; kind: ShapeKind; color: string; size: number }
  | { type: 'text'; color: string; fontSize: number; font: TextFont; weight: number }
  | { type: 'sticky'; color: string; font: TextFont }
  /** Places a new table of this size where the page is tapped. */
  | { type: 'table'; rows: number; cols: number }
  /** Draws a glowing trail that fades away and is never part of the note. */
  | { type: 'laser' }
  /** Drags the view with any pointer; nothing is drawn. */
  | { type: 'hand' };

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
