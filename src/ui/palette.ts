import { AUTO_INK } from '../engine/pens';

export interface NamedColor {
  label: string;
  color: string;
}

/** Writing inks. The first follows the paper: black on light, white on dark. */
export const INK_COLORS: NamedColor[] = [
  { label: 'Ink', color: AUTO_INK },
  { label: 'Graphite', color: '#5d626b' },
  { label: 'Blue-black', color: '#22395f' },
  { label: 'Blue', color: '#2358d8' },
  { label: 'Teal', color: '#0e8a84' },
  { label: 'Green', color: '#2e8f4d' },
  { label: 'Ochre', color: '#d49412' },
  { label: 'Orange', color: '#e2671b' },
  { label: 'Red', color: '#d3332b' },
  { label: 'Rose', color: '#c8337a' },
  { label: 'Violet', color: '#6944c8' },
  { label: 'Sepia', color: '#7a4a2b' },
];

export const HIGHLIGHT_COLORS: NamedColor[] = [
  { label: 'Yellow', color: '#ffd60a' },
  { label: 'Green', color: '#6ddc6d' },
  { label: 'Sky', color: '#5cc7f2' },
  { label: 'Pink', color: '#ff7db5' },
  { label: 'Orange', color: '#ffa14a' },
  { label: 'Lilac', color: '#b89bff' },
];

/** Sticky-note papers. */
export const STICKY_COLORS: NamedColor[] = [
  { label: 'Yellow', color: '#ffe27a' },
  { label: 'Peach', color: '#ffc59b' },
  { label: 'Pink', color: '#ffb3c7' },
  { label: 'Lilac', color: '#d6c2ff' },
  { label: 'Sky', color: '#b5dcff' },
  { label: 'Mint', color: '#b9eccb' },
];
