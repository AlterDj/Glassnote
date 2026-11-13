import { describe, expect, it } from 'vitest';
import { Arbiter } from '../engine/input/arbiter';
import { loudness } from './inkSound';

describe('writing sound', () => {
  it('is silent at rest, quiet for slow strokes and tops out for fast ones', () => {
    expect(loudness(0)).toBe(0);
    expect(loudness(0.05)).toBeGreaterThan(0.1);
    expect(loudness(0.05)).toBeLessThan(0.3);
    expect(loudness(0.9)).toBeGreaterThan(loudness(0.3));
    expect(loudness(1.8)).toBe(1);
    expect(loudness(40)).toBe(1);
    expect(loudness(-3)).toBe(0);
  });
});

describe('palm rejection setting', () => {
  const run = (palmContact: number, contact: number) => {
    let strokes = 0;
    const arbiter = new Arbiter({
      strokeStart: () => strokes++,
      strokeMove: () => undefined,
      strokeEnd: () => undefined,
      strokeCancel: () => undefined,
      gestureStart: () => undefined,
      gestureChange: () => undefined,
      gestureEnd: () => undefined,
      tap: () => undefined,
    });
    arbiter.config.palmContact = palmContact;
    arbiter.down({ id: 1, x: 10, y: 10, t: 0, kind: 'touch', contact });
    return strokes;
  };

  it('ignores a wide contact only at or above the chosen size', () => {
    expect(run(90, 70)).toBe(1);
    expect(run(90, 95)).toBe(0);
    // Strict catches the smaller patch that Normal lets through.
    expect(run(60, 70)).toBe(0);
    // Off: nothing is ever taken for a palm.
    expect(run(0, 300)).toBe(1);
  });
});
