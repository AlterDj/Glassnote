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

/** Fills for shapes: soft tints that keep an outline and text on top readable. */
export const FILL_COLORS: NamedColor[] = [
  { label: 'Grey', color: '#e7e9ee' },
  { label: 'Rose', color: '#ffd1d1' },
  { label: 'Peach', color: '#ffdcb8' },
  { label: 'Butter', color: '#fff1b8' },
  { label: 'Mint', color: '#c9f2d9' },
  { label: 'Sky', color: '#cde6ff' },
  { label: 'Lilac', color: '#e3d6ff' },
  { label: 'Ink', color: '#2a2d36' },
];

/** Lighter and darker shades of a colour, for fine choices around it. */
export function shadesOf(hex: string): string[] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return [];
  const v = parseInt(m[1], 16);
  const rgb = [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  const mix = (to: number, k: number) =>
    '#' +
    rgb
      .map((c) =>
        Math.round(c + (to - c) * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  return [mix(255, 0.6), mix(255, 0.3), hex.toLowerCase(), mix(0, 0.25), mix(0, 0.5)];
}
