import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { AUTO_INK, PENS } from '../../engine/pens';
import type { TextFont } from '../../engine/text';
import type { PenKind, ShapeKind, ShapeStyle, StickySize, TextAlign, ToolConfig } from '../../engine/types';

export type ActiveTool = 'pen' | 'highlighter' | 'eraser' | 'lasso' | 'add' | 'hand' | 'laser' | 'frame';
export type WritingPen = Exclude<PenKind, 'highlighter'>;
/** What the Add slot places: a sticky note, a text box or one of the shapes. */
export type AddKind = ShapeKind | 'text' | 'sticky' | 'table';

export const WRITING_PENS: WritingPen[] = ['fountain', 'fineliner', 'pencil', 'marker'];
export const SHAPE_KINDS: ShapeKind[] = ['rect', 'diamond', 'ellipse', 'triangle', 'line', 'arrow'];

/** Whether what the Add tool places is one of the shapes. */
export const isShapeKind = (kind: AddKind): kind is ShapeKind => (SHAPE_KINDS as string[]).includes(kind);

/** Eraser size limits, in screen px of radius. */
export const ERASER_MIN = 6;
export const ERASER_MAX = 40;

export const TEXT_SIZES = [
  { value: '16', label: 'S' },
  { value: '22', label: 'M' },
  { value: '32', label: 'L' },
  { value: '48', label: 'XL' },
];

export const TEXT_FONT_OPTIONS: { value: TextFont; label: string }[] = [
  { value: 'sans', label: 'Sans' },
  { value: 'mono', label: 'Mono' },
  { value: 'hand', label: 'Hand' },
];

export const TEXT_WEIGHTS = [
  { value: '400', label: 'Regular' },
  { value: '500', label: 'Medium' },
  { value: '700', label: 'Bold' },
];

const MAX_RECENT = 6;

const STICKY_DEFAULT = {
  size: 'M' as StickySize,
  weight: 450,
  align: 'left' as TextAlign,
  fontSize: null as number | null,
};

/** A pen set up the way you like it: which pen, what colour, how thick. */
export interface FavouritePen {
  pen: WritingPen;
  color: string;
  size: number;
}

export const FAVOURITE_SLOTS = 3;

interface ToolsState {
  active: ActiveTool;
  /** The tool to return to after placing a note or text box. */
  previous: Exclude<ActiveTool, 'add'>;
  /** Which writing pen the Pen slot holds. */
  pen: WritingPen;
  /** Each pen remembers its own size. */
  sizes: Record<PenKind, number>;
  penColor: string;
  highlighterColor: string;
  eraserMode: 'stroke' | 'precise';
  eraserRadius: number;
  /** Custom colours picked recently, newest first. */
  recentColors: string[];
  /** Saved pens, one per slot; null where nothing has been saved yet. */
  favourites: (FavouritePen | null)[];
  addKind: AddKind;
  /** The shape the Shapes button picks up. */
  lastShape: ShapeKind;
  /** Keep the tool in hand after placing a note, text or table (Excalidraw's lock). */
  lockTool: boolean;
  shapeSize: number;
  textSize: number;
  textFont: TextFont;
  textWeight: number;
  stickyColor: string;
  stickyFont: TextFont;
  /** How new shapes look, beyond colour and line width. */
  shapeStyle: ShapeStyle;
  textAlign: TextAlign;
  /** How new sticky notes look. */
  sticky: { size: StickySize; weight: number; align: TextAlign; fontSize: number | null };
  /** The size of a new table. */
  tableRows: number;
  tableCols: number;

  setActive(tool: ActiveTool): void;
  returnToPrevious(): void;
  setPen(pen: WritingPen): void;
  setLockTool(lock: boolean): void;
  /** Remember the pen in hand in a slot. */
  saveFavourite(slot: number): void;
  /** Pick up the pen saved in a slot. */
  pickFavourite(slot: number): void;
  setSize(pen: PenKind, size: number): void;
  setPenColor(color: string, custom?: boolean): void;
  setHighlighterColor(color: string): void;
  /** Keep a colour mixed by hand among the recent ones. */
  rememberColor(color: string): void;
  setEraserMode(mode: 'stroke' | 'precise'): void;
  setEraserRadius(radius: number): void;
  setAddKind(kind: AddKind): void;
  setShapeSize(size: number): void;
  setTextSize(size: number): void;
  setTextFont(font: TextFont): void;
  setTextWeight(weight: number): void;
  setStickyFont(font: TextFont): void;
  setStickyColor(color: string): void;
  setTableSize(rows: number, cols: number): void;
  setShapeStyle(patch: Partial<ShapeStyle>): void;
  setTextAlign(align: TextAlign): void;
  setStickyStyle(patch: Partial<ToolsState['sticky']>): void;
}

const defaultSizes = Object.fromEntries(Object.entries(PENS).map(([kind, spec]) => [kind, spec.defaultSize])) as Record<
  PenKind,
  number
>;

export const useTools = create<ToolsState>()(
  persist(
    (set) => ({
      active: 'pen',
      previous: 'pen',
      pen: 'fountain',
      sizes: defaultSizes,
      penColor: AUTO_INK,
      highlighterColor: '#ffd60a',
      eraserMode: 'stroke',
      eraserRadius: 14,
      recentColors: [],
      favourites: Array.from({ length: FAVOURITE_SLOTS }, () => null),
      addKind: 'sticky',
      lastShape: 'rect',
      lockTool: false,
      shapeSize: 2.5,
      textSize: 22,
      textFont: 'sans',
      textWeight: 400,
      stickyColor: '#ffe27a',
      stickyFont: 'sans',
      shapeStyle: {},
      textAlign: 'left',
      sticky: { size: 'M', weight: 450, align: 'left', fontSize: null },
      tableRows: 3,
      tableCols: 3,

      setActive: (active) => set((s) => ({ active, previous: s.active === 'add' ? s.previous : s.active })),
      returnToPrevious: () => set((s) => ({ active: s.previous })),
      setPen: (pen) => set({ pen }),
      setLockTool: (lockTool) => set({ lockTool }),
      saveFavourite: (slot) =>
        set((s) => ({
          favourites: s.favourites.map((f, i) =>
            i === slot ? { pen: s.pen, color: s.penColor, size: s.sizes[s.pen] } : f,
          ),
        })),
      pickFavourite: (slot) =>
        set((s) => {
          const f = s.favourites[slot];
          if (!f) return s;
          return {
            active: 'pen',
            pen: f.pen,
            penColor: f.color,
            sizes: { ...s.sizes, [f.pen]: f.size },
          };
        }),
      setSize: (pen, size) => set((s) => ({ sizes: { ...s.sizes, [pen]: size } })),
      setPenColor: (penColor, custom = false) =>
        set((s) => ({
          penColor,
          recentColors: custom
            ? [penColor, ...s.recentColors.filter((c) => c !== penColor)].slice(0, MAX_RECENT)
            : s.recentColors,
        })),
      setHighlighterColor: (highlighterColor) => set({ highlighterColor }),
      rememberColor: (color) =>
        set((s) => ({ recentColors: [color, ...s.recentColors.filter((c) => c !== color)].slice(0, MAX_RECENT) })),
      setEraserMode: (eraserMode) => set({ eraserMode }),
      setEraserRadius: (eraserRadius) => set({ eraserRadius }),
      setAddKind: (addKind) => set(isShapeKind(addKind) ? { addKind, lastShape: addKind } : { addKind }),
      setShapeSize: (shapeSize) => set({ shapeSize }),
      setTextSize: (textSize) => set({ textSize }),
      setTextFont: (textFont) => set({ textFont }),
      setTextWeight: (textWeight) => set({ textWeight }),
      setStickyFont: (stickyFont) => set({ stickyFont }),
      setStickyColor: (stickyColor) => set({ stickyColor }),
      setTableSize: (tableRows, tableCols) => set({ tableRows, tableCols }),
      setShapeStyle: (patch) => set((s) => ({ shapeStyle: { ...s.shapeStyle, ...patch } })),
      setTextAlign: (textAlign) => set({ textAlign }),
      setStickyStyle: (patch) => set((s) => ({ sticky: { ...STICKY_DEFAULT, ...s.sticky, ...patch } })),
    }),
    {
      name: 'glassnote.tools',
      version: 1,
      // Coming back to a pointer that leaves no ink would be a nasty surprise.
      partialize: (s) => (s.active === 'laser' ? { ...s, active: 'pen' as const } : s),
    },
  ),
);

/** What the engine should do with the next touch, given the current selections. */
export function toolConfig(s: ToolsState): ToolConfig {
  switch (s.active) {
    case 'eraser':
      return { type: 'eraser', mode: s.eraserMode, radius: s.eraserRadius };
    case 'lasso':
      return { type: 'lasso' };
    case 'hand':
      return { type: 'hand' };
    case 'laser':
      return { type: 'laser' };
    case 'frame':
      return { type: 'frame' };
    case 'highlighter':
      return {
        type: 'pen',
        pen: 'highlighter',
        color: s.highlighterColor,
        size: s.sizes.highlighter,
      };
    case 'add':
      if (s.addKind === 'sticky') {
        const n = { ...STICKY_DEFAULT, ...s.sticky };
        return {
          type: 'sticky',
          color: s.stickyColor,
          font: s.stickyFont,
          size: n.size,
          weight: n.weight,
          align: n.align,
          fontSize: n.fontSize ?? undefined,
        };
      }
      if (s.addKind === 'table') return { type: 'table', rows: s.tableRows ?? 3, cols: s.tableCols ?? 3 };
      if (s.addKind === 'text') {
        return {
          type: 'text',
          color: s.penColor,
          fontSize: s.textSize,
          font: s.textFont,
          weight: s.textWeight,
          align: s.textAlign ?? 'left',
        };
      }
      return { type: 'shape', kind: s.addKind, color: s.penColor, size: s.shapeSize, style: s.shapeStyle };
    case 'pen':
      return { type: 'pen', pen: s.pen, color: s.penColor, size: s.sizes[s.pen] };
  }
}
