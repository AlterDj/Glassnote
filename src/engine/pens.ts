import type { Paper, PaperPattern, PenKind } from './types';

export interface PenSpec {
  label: string;
  /** How much speed (or pressure) changes the line width: 0 = uniform. */
  thinning: number;
  smoothing: number;
  streamline: number;
  opacity: number;
  /** Fill with a graphite-like grain instead of solid colour. */
  grain: boolean;
  /** Square ends, like a chisel tip. */
  flatCaps: boolean;
  /** Tints what is beneath it instead of covering it, so it never hides writing. */
  tints: boolean;
  minSize: number;
  maxSize: number;
  defaultSize: number;
}

export const PENS: Record<PenKind, PenSpec> = {
  fountain: {
    label: 'Fountain pen',
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.35,
    opacity: 1,
    grain: false,
    flatCaps: false,
    tints: false,
    minSize: 1.5,
    maxSize: 9,
    defaultSize: 3,
  },
  fineliner: {
    label: 'Fineliner',
    thinning: 0.08,
    smoothing: 0.5,
    streamline: 0.35,
    opacity: 1,
    grain: false,
    flatCaps: false,
    tints: false,
    minSize: 1,
    maxSize: 6,
    defaultSize: 2,
  },
  pencil: {
    label: 'Pencil',
    thinning: 0.3,
    smoothing: 0.4,
    streamline: 0.3,
    opacity: 0.92,
    grain: true,
    flatCaps: false,
    tints: false,
    minSize: 1,
    maxSize: 7,
    defaultSize: 2.5,
  },
  marker: {
    label: 'Marker',
    thinning: 0,
    smoothing: 0.5,
    streamline: 0.4,
    opacity: 1,
    grain: false,
    flatCaps: false,
    tints: false,
    minSize: 4,
    maxSize: 26,
    defaultSize: 9,
  },
  highlighter: {
    label: 'Highlighter',
    thinning: 0,
    smoothing: 0.5,
    streamline: 0.45,
    opacity: 0.4,
    grain: false,
    flatCaps: true,
    tints: true,
    minSize: 10,
    maxSize: 44,
    defaultSize: 20,
  },
};

/** Colour value meaning "whatever contrasts with the paper": black on light, white on dark. */
export const AUTO_INK = 'ink';
export const INK_ON_LIGHT = '#1b1b1f';
export const INK_ON_DARK = '#f4f4f6';

export function resolveColor(color: string, paperDark: boolean): string {
  if (color !== AUTO_INK) return color;
  return paperDark ? INK_ON_DARK : INK_ON_LIGHT;
}

export const PAPER_COLORS: { label: string; color: string }[] = [
  { label: 'Paper', color: '#fbfbf9' },
  { label: 'Cream', color: '#f5eeda' },
  { label: 'White', color: '#ffffff' },
  { label: 'Grey', color: '#e2e4e8' },
  { label: 'Slate', color: '#1d1f23' },
];

export const PAPER_PATTERNS: { label: string; pattern: PaperPattern }[] = [
  { label: 'Blank', pattern: 'blank' },
  { label: 'Dots', pattern: 'dots' },
  { label: 'Ruled', pattern: 'ruled' },
  { label: 'Grid', pattern: 'grid' },
];

export const DEFAULT_PAPER: Paper = { color: '#fbfbf9', pattern: 'dots' };
export const DARK_PAPER: Paper = { color: '#1d1f23', pattern: 'dots' };

/** Paper for a new note: Slate while the phone is in dark mode, light otherwise. */
export function defaultPaper(): Paper {
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  return dark ? DARK_PAPER : DEFAULT_PAPER;
}
