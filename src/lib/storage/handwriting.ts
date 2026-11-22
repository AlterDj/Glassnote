/**
 * The person's own letters, written once on the My handwriting sheet, for Write as
 * letters. Each sample is kept in units where the x-height is 100 and the baseline 0, so
 * it can be drawn at any size. Kept on this device, and in library backups.
 */

import type { FontTable, Glyph } from '@/engine/letters/typeset';
import { getPref, setPref } from '@/store/db';

export const HANDWRITING_KEY = 'handwriting';

/** The letters the sheet asks for, in the order it asks, grouped for its tabs. */
export const HANDWRITING_GROUPS: { label: string; chars: string }[] = [
  { label: 'abc', chars: 'abcdefghijklmnopqrstuvwxyz' },
  { label: 'ABC', chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' },
  { label: '123', chars: '0123456789' },
  { label: 'äöü', chars: 'äöüÄÖÜß' },
  { label: '.,!', chars: '.,!?-\'"():;' },
];

/** A character may have this many drawings; more replace the oldest. */
export const MAX_SAMPLES = 2;

const UNITS = 100;
/** Space left either side of a letter, in x-heights. */
const SIDE = 0.075;

export interface Handwriting extends FontTable {
  glyphs: Record<string, Glyph[]>;
}

export const emptyHandwriting = (): Handwriting => ({ xHeight: UNITS, baseline: 0, glyphs: {} });

/**
 * A written character as a glyph: its strokes (flat [x, y, pressure, …]) measured against
 * the guide it was written in, made relative to its own left edge.
 */
export function sampleToGlyph(strokes: number[][], guide: { baseline: number; xHeight: number }): Glyph | null {
  let minX = Infinity;
  let maxX = -Infinity;
  for (const pts of strokes) {
    for (let i = 0; i < pts.length; i += 3) {
      minX = Math.min(minX, pts[i]);
      maxX = Math.max(maxX, pts[i]);
    }
  }
  if (!Number.isFinite(minX)) return null;
  const k = UNITS / guide.xHeight;
  const side = SIDE * UNITS;
  const lines = strokes
    .filter((pts) => pts.length >= 3)
    .map((pts) => {
      const line: number[] = [];
      for (let i = 0; i < pts.length; i += 3) {
        line.push(round((pts[i] - minX) * k + side), round((pts[i + 1] - guide.baseline) * k));
      }
      // A dot is one point; give it a second so it can be drawn.
      if (line.length === 2) line.push(line[0] + 2, line[1]);
      return line;
    });
  return [round((maxX - minX) * k + side * 2), lines];
}

/** Add a drawing of a character, keeping at most MAX_SAMPLES. */
export function addSample(table: Handwriting, ch: string, glyph: Glyph): Handwriting {
  const list = [...(table.glyphs[ch] ?? []), glyph].slice(-MAX_SAMPLES);
  return { ...table, glyphs: { ...table.glyphs, [ch]: list } };
}

export function removeSamples(table: Handwriting, ch: string): Handwriting {
  const { [ch]: _gone, ...rest } = table.glyphs;
  return { ...table, glyphs: rest };
}

/** Mine is offered once the whole lowercase alphabet is written. */
export function hasLowercase(table: Handwriting | null): boolean {
  return !!table && [...HANDWRITING_GROUPS[0].chars].every((c) => table.glyphs[c]?.length);
}

export async function loadHandwriting(): Promise<Handwriting | null> {
  try {
    return await getPref<Handwriting>(HANDWRITING_KEY);
  } catch {
    return null;
  }
}

export async function saveHandwriting(table: Handwriting): Promise<void> {
  await setPref(HANDWRITING_KEY, table);
}

const round = (v: number) => Math.round(v * 10) / 10;
