import { describe, expect, it } from 'vitest';
import { canTypeset, measureWord, typesetWord, type LetterStyle } from './typeset';

const ALPHABET =
  'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789äöüÄÖÜß.,;:!?\'"-()';
const STYLES: LetterStyle[] = ['print', 'script'];

const bounds = (els: { points: number[] }[]) => {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const el of els) {
    for (let i = 0; i < el.points.length; i += 3) {
      minX = Math.min(minX, el.points[i]);
      maxX = Math.max(maxX, el.points[i]);
      minY = Math.min(minY, el.points[i + 1]);
      maxY = Math.max(maxY, el.points[i + 1]);
    }
  }
  return { minX, maxX, minY, maxY };
};

describe('writing words in a handwriting font', () => {
  it('has every English and German letter in both styles', () => {
    for (const style of STYLES) expect(canTypeset(ALPHABET, style)).toBe(true);
  });

  it('stands an n on the baseline at the asked height', () => {
    for (const style of STYLES) {
      const b = bounds(
        typesetWord('n', { x: 10, baseline: 200, xHeight: 20, style, pen: 'fountain', color: 'ink', size: 3 }),
      );
      expect(Math.abs(b.maxY - 200)).toBeLessThan(2);
      expect(Math.abs(200 - b.minY - 20)).toBeLessThan(3);
      expect(b.minX).toBeGreaterThanOrEqual(10 - 2);
    }
  });

  it('runs left to right, as wide as measured, with valid ink points', () => {
    const opts = { x: 0, baseline: 50, xHeight: 16, style: 'print' as const, pen: 'pencil' as const, color: '#2358d8', size: 2 };
    const els = typesetWord('Größe', opts);
    expect(els.length).toBeGreaterThan(4);
    for (const el of els) {
      expect(el.points.length % 3).toBe(0);
      expect(el.points.length).toBeGreaterThanOrEqual(6);
      expect(el.points.every(Number.isFinite)).toBe(true);
      expect(el).toMatchObject({ type: 'stroke', pen: 'pencil', color: '#2358d8', size: 2 });
    }
    const b = bounds(els);
    expect(b.maxX).toBeLessThanOrEqual(measureWord('Größe', 'print', 16) + 1);
    const first = bounds([els[0]]);
    expect(first.minX).toBeLessThan(b.maxX / 3);
  });
});
