import { describe, expect, it } from 'vitest';
import { typesetWord } from '../letters/typeset';
import type { StrokeElement } from '../types';
import { isScribble, scribbleTargets } from './scribble';

/** A zigzag scratch: `n` swings of width `w`, drifting down by `drift` each swing. */
function zigzag(x: number, y: number, w: number, n: number, drift = 3): number[] {
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const tx = i % 2 === 0 ? x : x + w;
    const ty = y + i * drift;
    // A few points along each swing.
    const px = pts.length ? pts[pts.length - 3] : tx;
    const py = pts.length ? pts[pts.length - 2] : ty;
    for (let k = 1; k <= 6; k++) pts.push(px + ((tx - px) * k) / 6, py + ((ty - py) * k) / 6, 0.5);
  }
  return pts;
}

const stroke = (id: string, points: number[]): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fountain',
  color: 'ink',
  size: 2,
  points,
});
const word = (text: string, x: number, y: number) =>
  typesetWord(text, { x, baseline: y, xHeight: 16, style: 'print', pen: 'fountain', color: 'ink', size: 2 });

describe('scribble out to erase', () => {
  it('knows a quick scratch-out', () => {
    expect(isScribble(zigzag(0, 0, 80, 8), 1, 300)).toBe(true);
  });

  it('is not fooled by writing, coils, slow zigzags or a few swings', () => {
    // Letters with sharp back-and-forth turns.
    for (const text of ['mmm', 'www', 'zigzag', 'minimum']) {
      const pts = word(text, 0, 100).flatMap((s) => s.points);
      for (const s of word(text, 0, 100)) expect(isScribble(s.points, 1, 200), text).toBe(false);
      expect(isScribble(pts, 1, 600), `${text} joined`).toBe(false);
    }
    // A coil of loops moving to the right.
    const coil: number[] = [];
    for (let i = 0; i <= 120; i++) {
      const a = (i / 120) * Math.PI * 12;
      coil.push(i * 1.5 + Math.cos(a) * 10, 100 + Math.sin(a) * 10, 0.5);
    }
    expect(isScribble(coil, 1, 300)).toBe(false);
    // Too slow, or too few swings.
    expect(isScribble(zigzag(0, 0, 80, 8), 1, 6000)).toBe(false);
    expect(isScribble(zigzag(0, 0, 80, 3), 1, 200)).toBe(false);
  });

  it('erases just the word underneath', () => {
    const hello = word('hello', 20, 100).map((s, i) => stroke(`h${i}`, s.points));
    const there = word('there', 200, 100).map((s, i) => stroke(`t${i}`, s.points));
    const scratch = zigzag(16, 84, 80, 10, 2);
    const hit = scribbleTargets(scratch, [...hello, ...there], 4).map((e) => e.id);
    expect(hit.length).toBeGreaterThan(0);
    expect(hit.every((id) => id.startsWith('h'))).toBe(true);
    // Nothing under it: nothing to erase.
    expect(scribbleTargets(zigzag(400, 400, 80, 10), [...hello, ...there], 4)).toEqual([]);
  });

  it('never erases locked pages', () => {
    const page = { ...stroke('p', zigzag(0, 0, 80, 4)), locked: true };
    expect(scribbleTargets(zigzag(0, 0, 80, 8), [page], 4)).toEqual([]);
  });
});
