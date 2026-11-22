import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { buildBackup, importBackup } from '@/store/backup';
import {
  addSample,
  emptyHandwriting,
  hasLowercase,
  HANDWRITING_GROUPS,
  loadHandwriting,
  MAX_SAMPLES,
  sampleToGlyph,
  saveHandwriting,
} from './handwriting';

const guide = { baseline: 300, xHeight: 40 };
// An "n" written in the guide: up from the baseline, over the top, back down.
const n = [[100, 300, 0.5, 100, 260, 0.5, 120, 258, 0.5, 130, 270, 0.5, 130, 300, 0.5]];

describe('my handwriting', () => {
  it('measures a written letter against the guide it was written in', () => {
    const [adv, lines] = sampleToGlyph(n, guide)!;
    // x-height 40 becomes 100 units: the n is 30 wide plus a little either side.
    expect(adv).toBeCloseTo(75 + 15, 0);
    const ys = lines[0].filter((_, i) => i % 2 === 1);
    expect(Math.max(...ys)).toBe(0);
    expect(Math.min(...ys)).toBeCloseTo(-105, 0);
    expect(lines[0][0]).toBeCloseTo(7.5, 1);
  });

  it('keeps two drawings of a letter at most, and knows when lowercase is done', () => {
    const g = sampleToGlyph(n, guide)!;
    let t = emptyHandwriting();
    for (let i = 0; i < 4; i++) t = addSample(t, 'n', g);
    expect(t.glyphs.n.length).toBe(MAX_SAMPLES);
    expect(hasLowercase(t)).toBe(false);
    for (const c of HANDWRITING_GROUPS[0].chars) t = addSample(t, c, g);
    expect(hasLowercase(t)).toBe(true);
  });

  it('is saved on the device and travels in library backups', async () => {
    const t = addSample(emptyHandwriting(), 'n', sampleToGlyph(n, guide)!);
    await saveHandwriting(t);
    expect(await loadHandwriting()).toEqual(t);
    const backup = await buildBackup();
    expect(backup.handwriting).toEqual(t);
    // A single-note file never carries it.
    expect((await buildBackup([])).handwriting).toBeUndefined();
    await importBackup(backup);
    expect(await loadHandwriting()).toEqual(t);
  });
});
