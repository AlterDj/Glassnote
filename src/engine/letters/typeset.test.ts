import { describe, expect, it } from 'vitest';
import { canTypeset, measureWord, setMyHandwriting, typesetWord, type FontTable, type LetterStyle } from './typeset';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789äöüÄÖÜß.,;:!?\'"-()';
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
    const opts = {
      x: 0,
      baseline: 50,
      xHeight: 16,
      style: 'print' as const,
      pen: 'pencil' as const,
      color: '#2358d8',
      size: 2,
    };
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

describe('taking on how a word was written', () => {
  const base = { x: 0, baseline: 100, xHeight: 20, pen: 'fountain' as const, color: 'ink', size: 2 };

  it('stretches to about the written width, within limits', () => {
    const plain = bounds(typesetWord('hello', { ...base, style: 'print' }));
    const w = plain.maxX - plain.minX;
    const wide = bounds(typesetWord('hello', { ...base, style: 'print', match: { slant: 0.05, width: w * 1.2 } }));
    expect((wide.maxX - wide.minX) / w).toBeGreaterThan(1.1);
    const huge = bounds(typesetWord('hello', { ...base, style: 'print', match: { slant: 0.05, width: w * 5 } }));
    expect((huge.maxX - huge.minX) / w).toBeLessThan(1.4);
  });

  it('leans the letters the way the word leaned', () => {
    const upright = typesetWord('lll', { ...base, style: 'print', match: { slant: 0, width: 30 } });
    const leaning = typesetWord('lll', { ...base, style: 'print', match: { slant: 0.3, width: 30 } });
    // The top of the first l moves right relative to its foot.
    const lean = (s: { points: number[] }) => {
      const p = s.points;
      let top = 0;
      let foot = 0;
      for (let i = 0; i < p.length; i += 3) {
        if (p[i + 1] < p[top + 1]) top = i;
        if (p[i + 1] > p[foot + 1]) foot = i;
      }
      return p[top] - p[foot];
    };
    expect(lean(leaning[0])).toBeGreaterThan(lean(upright[0]) + 4);
  });
});

describe('letters in my own handwriting', () => {
  const base = { x: 0, baseline: 100, xHeight: 20, pen: 'fountain' as const, color: 'ink', size: 2 };
  // A tiny set, in its own units: x-height 100, baseline 0. Two drawings of "a".
  const table = {
    xHeight: 100,
    baseline: 0,
    glyphs: {
      a: [
        [80, [[10, -100, 70, -100, 70, 0, 10, 0]]],
        [80, [[10, -90, 70, -90, 70, 0]]],
      ],
      b: [80, [[10, -200, 10, 0, 60, 0]]],
    },
  } as unknown as FontTable;

  it('uses my letters where I wrote them and print for the rest', () => {
    setMyHandwriting(table);
    const mine = typesetWord('ab', { ...base, style: 'mine' });
    // My "a" is one line, my "b" one line.
    expect(mine.length).toBe(2);
    const withX = typesetWord('abn', { ...base, style: 'mine' });
    expect(withX.length).toBeGreaterThan(2);
    // The borrowed n stands on the same baseline.
    const x = bounds(withX.slice(2));
    expect(Math.abs(x.maxY - 100)).toBeLessThan(3);
    setMyHandwriting(null);
  });

  it('varies repeated letters between my drawings, and makes umlauts from my vowels', () => {
    setMyHandwriting(table);
    const aa = typesetWord('aa', { ...base, style: 'mine' });
    expect(aa[0].points.length).not.toBe(aa[1].points.length);
    const umlaut = typesetWord('ä', { ...base, style: 'mine' });
    // My "a", plus two dots above it.
    expect(umlaut.length).toBe(3);
    expect(Math.max(...umlaut[1].points.filter((_, i) => i % 3 === 1))).toBeLessThan(100 - 20);
    setMyHandwriting(null);
  });
});
