import { describe, expect, it } from 'vitest';
import { typesetWord } from '../letters/typeset';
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
    for (const level of ['gentle', 'strong'] as const) {
      const t = polishLine(l, { level, ruled: false });
      const lim = NEAT.levels[level];
      expect(t.s).toBeGreaterThanOrEqual(lim.scale[0]);
      expect(t.s).toBeLessThanOrEqual(lim.scale[1]);
      expect(Math.abs(Math.atan(t.shear))).toBeLessThanOrEqual((NEAT.maxSlantDeg * Math.PI) / 180 + 1e-3);
      expect(Math.abs(t.ty)).toBeLessThanOrEqual(lim.maxMove * l[0].xHeight + 1e-3);
    }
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

describe('with real letter shapes', () => {
  // Real letters, with capitals, ascenders, descenders and dots, from the handwriting fonts.
  const ink = (text: string, x: number, baseline: number, xHeight: number, style: 'print' | 'script' = 'print') =>
    typesetWord(text, { x, baseline, xHeight, style, pen: 'fountain', color: 'ink', size: 2 }).map((s) => s.points);

  it('measures the x-height and baseline despite capitals, ascenders and descenders', () => {
    for (const style of ['print', 'script'] as const) {
      for (const text of ['Ich', 'heiße', 'Dhruv', 'typography', 'Hallo']) {
        const m = wordMetrics(ink(text, 0, 200, 16, style));
        expect(Math.abs(m.baseline - 200), `${style} ${text} baseline`).toBeLessThan(3);
        expect(m.xHeight / 16, `${style} ${text} x-height`).toBeGreaterThan(0.75);
        expect(m.xHeight / 16, `${style} ${text} x-height`).toBeLessThan(1.3);
      }
    }
  });

  const feed = (f: WordFinder, words: number[][][]) => {
    const found: string[][] = [];
    let id = 0;
    let t = 0;
    for (const strokes of words) {
      for (const points of strokes) {
        const done = f.add({ id: String(id++), points, t: (t += 120) });
        if (done) found.push(done.ids);
      }
    }
    const last = f.finishPending();
    if (last) found.push(last.ids);
    return found;
  };

  it('finds the words of a line with capitals and ascenders, even with tight gaps', () => {
    for (const gap of [1, 0.7]) {
      const x = 16;
      const words: number[][][] = [];
      let left = 20;
      for (const text of ['Ich', 'heiße', 'Dhruv']) {
        const strokes = ink(text, left, 200, x);
        words.push(strokes);
        left = Math.max(...strokes.flatMap((p) => p.filter((_, i) => i % 3 === 0))) + gap * x;
      }
      const found = feed(new WordFinder(), words);
      expect(
        found.map((w) => w.length),
        `gap ${gap}`,
      ).toEqual(words.map((w) => w.length));
    }
  });

  it('keeps umlaut dots added after a pause with their word', () => {
    const f = new WordFinder();
    const strokes = ink('über', 20, 200, 16);
    // The print ü draws its two dots as their own short strokes: send them last, late.
    const dots = strokes.filter((p) => Math.max(...p.filter((_, i) => i % 3 === 1)) < 200 - 16 * 1.1);
    const body = strokes.filter((p) => !dots.includes(p));
    expect(dots.length).toBe(2);
    let id = 0;
    for (const points of body) f.add({ id: String(id++), points, t: 100 * id });
    expect(f.finishPending()?.ids.length).toBe(body.length);
    for (const points of dots) expect(f.add({ id: String(id++), points, t: 3000 + id })).toBeNull();
    expect(f.pending).toBe(false);
  });

  it('evens out a wobbly line in small steps', () => {
    for (const level of ['gentle', 'strong'] as const) {
      const cap = NEAT.levels[level].maxMove;
      const offsets = [0, 6, -5, 4, -6, 5, -3];
      const sizes = [16, 19, 13, 18, 14, 17, 15];
      const line: WordMetrics[] = [];
      let left = 20;
      offsets.forEach((dy, i) => {
        const m = wordMetrics(ink('word', left, 200 + dy, sizes[i]));
        const t = polishLine([...line, m], { level, ruled: false });
        expect(Math.abs(t.ty), `${level} move ${i}`).toBeLessThanOrEqual(
          cap * (line.length ? median(line.map((w) => w.xHeight)) : m.xHeight) + 1e-3,
        );
        line.push(transformMetrics(m, t));
        left = line[line.length - 1].maxX + 12;
      });
      const bases = line.map((w) => w.baseline);
      const heights = line.map((w) => w.xHeight);
      const rawSpread = Math.max(...offsets) - Math.min(...offsets);
      expect(Math.max(...bases) - Math.min(...bases), `${level} level`).toBeLessThan(
        rawSpread * (level === 'strong' ? 0.5 : 0.75),
      );
      expect(Math.max(...heights) / Math.min(...heights), `${level} size`).toBeLessThan(19 / 13);
    }
  });
});

function median(v: number[]): number {
  const s = v.slice().sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

describe("settling onto a page's own rules", () => {
  it('puts the first word of a line on the nearest rule given', () => {
    const rule = (y: number) => 90 + Math.round((y - 90) / 27) * 27;
    const t = polishLine([wordMetrics([word(0, 120, 18)])], { level: 'gentle', ruled: false, rule });
    // From a baseline of 120 to the rule at 117.
    expect(t.ty).toBeCloseTo(-3, 0);
  });
});
