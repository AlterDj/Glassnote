/**
 * Table backgrounds. A table sits on its own card so it reads as one thing on the page;
 * each fill has a light and a dark version, picked by the paper under it, so writing in
 * the cells keeps the same contrast as writing on the paper.
 */

export type TableFill = 'card' | 'none' | 'grey' | 'yellow' | 'blue' | 'green' | 'pink';

export const TABLE_FILLS: { fill: TableFill; label: string; light: string; dark: string }[] = [
  { fill: 'card', label: 'Card', light: '#f2f4f8', dark: '#2c2f36' },
  { fill: 'grey', label: 'Grey', light: '#eef0f3', dark: '#33363d' },
  { fill: 'yellow', label: 'Yellow', light: '#fff4c7', dark: '#3b3622' },
  { fill: 'blue', label: 'Blue', light: '#e2edff', dark: '#1f2b40' },
  { fill: 'green', label: 'Green', light: '#ddf3e3', dark: '#1e3427' },
  { fill: 'pink', label: 'Pink', light: '#fde3ea', dark: '#3d2330' },
  { fill: 'none', label: 'No fill', light: 'transparent', dark: 'transparent' },
];

/** The colour a table is filled with on this paper; null for no fill. Tables made before fills had none get the card. */
export function tableFillColor(fill: string | undefined, paperDark: boolean): string | null {
  const f = TABLE_FILLS.find((t) => t.fill === fill) ?? TABLE_FILLS[0];
  if (f.fill === 'none') return null;
  return paperDark ? f.dark : f.light;
}
