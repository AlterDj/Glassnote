import { describe, expect, it } from 'vitest';
import {
  applyTransform,
  findCorners,
  IDENTITY,
  isWriting,
  NEAT,
  polishLine,
  resample,
  smoothStroke,
  transformMetrics,
  WordFinder,
  wordMetrics,
  type WordMetrics,
} from './neaten';

/** A seeded wobble, so the tests always see the same shaky line. */
function wobble(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1103515245 + 12345) % 2147483648;
    return a / 2147483648 - 0.5;
  };
}

const line = (x0: number, y0: number, x1: number, y1: number, n: number, jitter = 0, seed = 1) => {
  const r = wobble(seed);
  const pts: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    pts.push(x0 + (x1 - x0) * t + r() * jitter, y0 + (y1 - y0) * t + r() * jitter, 0.5);
  }
  return pts;
};

/** A small word-like squiggle: up-and-down strokes across a band, leaning by `lean`. */
function word(x: number, baseline: number, xHeight: number, letters = 4, lean = 0) {
  const pts: number[] = [];
  const w = xHeight * 0.6;
  for (let i = 0; i <= letters * 8; i++) {
    const t = i / 8;
    const phase = t % 1;
    const up = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    const y = baseline - up * xHeight;
    pts.push(x + t * w + (baseline - y) * Math.tan(lean), y, 0.5);
  }
  return pts;
}

const distanceToLine = (pts: number[], y: number) => {
  let sum = 0;
  for (let i = 1; i < pts.length; i += 3) sum += (pts[i] - y) ** 2;
  return sum / (pts.length / 3);
};

describe('smoothing a stroke', () => {
  it('respaces points evenly and keeps both ends', () => {
    const pts = [0, 0, 0.5, 10, 0, 0.5, 10, 4, 0.5];
    const out = resample(pts, 1);
    expect(out.slice(0, 2)).toEqual([0, 0]);
    expect(out.slice(-3, -1)).toEqual([10, 4]);
    expect(out.length / 3).toBe(15);
  });

  it('takes the wobble out of a shaky line', () => {
    const shaky = line(0, 50, 200, 50, 120, 3);
    const { from, to } = smoothStroke(shaky, 'gentle', 1);
    expect(to.length).toBe(from.length);
    expect(distanceToLine(to, 50)).toBeLessThan(distanceToLine(from, 50) * 0.5);
    const strong = smoothStroke(shaky, 'strong', 1).to;
    expect(distanceToLine(strong, 50)).toBeLessThan(distanceToLine(to, 50));
  });

  it('keeps the ends exactly where they were', () => {
    const shaky = line(0, 0, 100, 30, 80, 2);
    const { from, to } = smoothStroke(shaky, 'strong', 1);
    expect(to.slice(0, 2)).toEqual(from.slice(0, 2));
    expect(to.slice(-3, -1)).toEqual(from.slice(-3, -1));
  });

  it('keeps a sharp corner sharp', () => {
    // A "V": down to (50, 60), back up.
    const v = [...line(0, 0, 50, 60, 40), ...line(50, 60, 100, 0, 40).slice(3)];
    const { to } = smoothStroke(v, 'strong', 1);
    let lowest = 0;
    for (let i = 1; i < to.length; i += 3) lowest = Math.max(lowest, to[i]);
    expect(lowest).toBeGreaterThan(59);
    const corners = findCorners(resample(v, 1.5), 4, NEAT.cornerDeg);
    expect(corners.length).toBe(1);
  });
});

describe('telling writing from drawing', () => {
  it('accepts a word-sized stroke from a writing pen', () => {
    expect(isWriting('fountain', word(0, 40, 14), 1)).toBe(true);
  });

  it('leaves highlights, big drawings and long lines alone', () => {
    expect(isWriting('highlighter', word(0, 40, 14), 1)).toBe(false);
    expect(isWriting('pencil', line(0, 0, 0, 300, 50), 1)).toBe(false);
    expect(isWriting('pencil', line(0, 0, 900, 0, 50), 1)).toBe(false);
    // The same word, seen zoomed far in, is a big drawing on screen.
    expect(isWriting('fineliner', word(0, 40, 14), 20)).toBe(false);
  });
});

describe('measuring a word', () => {
  it('finds its band, baseline and lean', () => {
    const upright = wordMetrics([word(0, 100, 20)]);
    expect(upright.baseline).toBeGreaterThan(95);
    expect(upright.baseline).toBeLessThan(105);
    expect(upright.core).toBeGreaterThan(6);
    expect(upright.core).toBeLessThan(14);
    expect(Math.abs(upright.slant)).toBeLessThan(0.05);

    const leaning = wordMetrics([word(0, 100, 20, 4, 0.3)]);
    expect(leaning.slant).toBeGreaterThan(0.2);
  });
});

describe('polishing a line', () => {
  const lineOf = (...words: number[][]): WordMetrics[] => words.map((w) => wordMetrics([w]));

  it('does nothing when off, or for the first word on plain paper', () => {
    const l = lineOf(word(0, 100, 20), word(60, 110, 26));
    expect(polishLine(l, { level: 'off', ruled: false })).toBe(IDENTITY);
    const first = polishLine(lineOf(word(0, 100, 20)), { level: 'strong', ruled: false });
    expect(first.s).toBe(1);
    expect(first.ty).toBe(0);
  });

  it('moves a low, oversized word towards the line, by more when strong', () => {
    const l = lineOf(word(0, 100, 20), word(60, 100, 20), word(120, 108, 26));
    const gentle = polishLine(l, { level: 'gentle', ruled: false });
    const strong = polishLine(l, { level: 'strong', ruled: false });
    expect(gentle.ty).toBeLessThan(0);
    expect(strong.ty).toBeLessThan(gentle.ty);
    expect(gentle.s).toBeLessThan(1);
    expect(strong.s).toBeLessThan(gentle.s);

    const after = transformMetrics(l[2], strong);
    expect(Math.abs(after.baseline - l[0].baseline)).toBeLessThan(Math.abs(l[2].baseline - l[0].baseline));
  });

  it('never changes a word by more than the limits', () => {
    const l = lineOf(word(0, 100, 20), word(60, 300, 80, 4, 0.6));
    const t = polishLine(l, { level: 'strong', ruled: false });
    expect(t.s).toBeGreaterThanOrEqual(NEAT.scale[0]);
    expect(t.s).toBeLessThanOrEqual(NEAT.scale[1]);
    expect(Math.abs(Math.atan(t.shear))).toBeLessThanOrEqual((NEAT.maxSlantDeg * Math.PI) / 180 + 1e-3);
    expect(Math.abs(t.ty)).toBeLessThanOrEqual(NEAT.maxShift * l[0].core + 1e-3);
  });

  it('straightens a word that leans more than the rest', () => {
    const l = lineOf(word(0, 100, 20), word(60, 100, 20, 4, 0.35));
    const t = polishLine(l, { level: 'strong', ruled: false });
    expect(transformMetrics(l[1], t).slant).toBeLessThan(l[1].slant);
    const moved = wordMetrics([applyTransform(word(60, 100, 20, 4, 0.35), t)]);
    expect(moved.slant).toBeLessThan(l[1].slant);
  });

  it('settles words onto the rules of ruled paper', () => {
    // Rules every 32: the nearest rule to a baseline of 101 is 96.
    const t = polishLine(lineOf(word(0, 101, 20)), { level: 'gentle', ruled: true });
    const after = transformMetrics(wordMetrics([word(0, 101, 20)]), t);
    expect(after.baseline).toBeCloseTo(96, 0);
  });

  it('evens out the gaps between words without ever overlapping them', () => {
    const l = lineOf(word(0, 100, 20), word(70, 100, 20), word(140, 100, 20), word(260, 100, 20));
    const t = polishLine(l, { level: 'strong', ruled: false });
    expect(t.tx).toBeLessThan(0);
    const tight = lineOf(word(0, 100, 20), word(46, 100, 20));
    const t2 = polishLine(tight, { level: 'strong', ruled: false });
    const after = transformMetrics(tight[1], t2);
    expect(after.minX - tight[0].maxX).toBeGreaterThanOrEqual(NEAT.minGap * tight[0].core - 1e-6);
  });
});

describe('finding words as they are written', () => {
  it('groups close strokes into a word and starts a new one after a gap', () => {
    const f = new WordFinder();
    expect(f.add({ id: 'a', points: word(0, 100, 20, 2), t: 0 })).toBeNull();
    // Close behind: the same word.
    expect(f.add({ id: 'b', points: word(26, 100, 20, 2), t: 300 })).toBeNull();
    // A word-sized gap later: the first word is finished.
    const done = f.add({ id: 'c', points: word(80, 100, 20, 2), t: 600 });
    expect(done?.ids).toEqual(['a', 'b']);
    expect(done?.line).toEqual([]);
    const next = f.finishPending();
    expect(next?.ids).toEqual(['c']);
    expect(next?.line.length).toBe(1);
  });

  it('starts a new line when the writing moves down the page', () => {
    const f = new WordFinder();
    f.add({ id: 'a', points: word(0, 100, 20, 2), t: 0 });
    f.finishPending();
    f.add({ id: 'b', points: word(0, 200, 20, 2), t: 900 });
    expect(f.finishPending()?.line).toEqual([]);
  });

  it('treats a late dot on the last word as part of it', () => {
    const f = new WordFinder();
    f.add({ id: 'a', points: word(0, 100, 20, 3), t: 0 });
    f.finishPending();
    expect(f.add({ id: 'dot', points: [20, 70, 0.5, 21, 70, 0.5], t: 800 })).toBeNull();
    expect(f.pending).toBe(false);
  });
});
