/**
 * Neat handwriting: polishes the person's own writing as it goes, without reading it.
 *
 * Two passes, both plain geometry on a stroke's [x, y, pressure, …] points:
 *  - each stroke, as it lifts, loses the wobble a capacitive stylus adds, while its
 *    corners stay sharp;
 *  - each finished word is nudged towards the rest of its line: onto the same level
 *    (or onto the rule on ruled paper), to the same size, slant and spacing.
 *
 * Nothing is recognised; words are found by where and when strokes were made.
 */

import type { PenKind } from '../types';

export type NeatLevel = 'off' | 'gentle' | 'strong';

/** Every number that decides how neat writing behaves, in one place for tuning. */
export const NEAT = {
  levels: {
    gentle: { sigmaPx: 2, k: 0.55 },
    strong: { sigmaPx: 3.5, k: 0.9 },
  },
  /** Points are respaced this far apart along the stroke, in screen px. */
  stepPx: 1.5,
  /** A turn sharper than this, measured over `cornerPx` either side, is a corner. */
  cornerDeg: 50,
  cornerPx: 6,
  /** A stroke bigger than this on screen is a drawing, not lettering. */
  maxWritingPx: { w: 600, h: 140, length: 1500 },
  /** Limits on how much a word may change. */
  scale: [0.85, 1.18] as const,
  maxSlantDeg: 12,
  /** Largest move up or down, in core heights (about half an x-height each). */
  maxShift: 1.2,
  /** Largest move sideways, in core heights. */
  maxSlide: 2,
  /** Words are never pushed closer than this, in core heights. */
  minGap: 0.6,
  /** Space between rules on ruled paper, in world units (matches the renderer). */
  ruleStep: 32,
};

const PENS_THAT_WRITE: PenKind[] = ['fountain', 'fineliner', 'pencil', 'marker'];

// ── Smoothing one stroke ─────────────────────────────────────────────────────

/**
 * Respace a stroke's points evenly along its length, `step` world units apart. Keeps the
 * first and last point exactly.
 */
export function resample(points: number[], step: number): number[] {
  const n = points.length / 3;
  if (n < 2 || step <= 0) return points.slice();
  const out = [points[0], points[1], points[2]];
  let carry = 0;
  for (let i = 1; i < n; i++) {
    const ax = points[(i - 1) * 3];
    const ay = points[(i - 1) * 3 + 1];
    const ap = points[(i - 1) * 3 + 2];
    const bx = points[i * 3];
    const by = points[i * 3 + 1];
    const bp = points[i * 3 + 2];
    const len = Math.hypot(bx - ax, by - ay);
    let d = step - carry;
    while (d <= len) {
      const t = d / len;
      out.push(ax + (bx - ax) * t, ay + (by - ay) * t, ap + (bp - ap) * t);
      d += step;
    }
    carry = len - (d - step);
  }
  const last = (n - 1) * 3;
  const lx = out[out.length - 3];
  const ly = out[out.length - 2];
  if (Math.hypot(points[last] - lx, points[last + 1] - ly) > step * 0.25) {
    out.push(points[last], points[last + 1], points[last + 2]);
  } else {
    out[out.length - 3] = points[last];
    out[out.length - 2] = points[last + 1];
    out[out.length - 1] = points[last + 2];
  }
  return out;
}

/** Indices of the points where the stroke turns sharply; these never move. */
export function findCorners(points: number[], window: number, cornerDeg: number): number[] {
  const n = points.length / 3;
  const turn: number[] = new Array(n).fill(0);
  const limit = (cornerDeg * Math.PI) / 180;
  for (let i = window; i < n - window; i++) {
    const ax = points[i * 3] - points[(i - window) * 3];
    const ay = points[i * 3 + 1] - points[(i - window) * 3 + 1];
    const bx = points[(i + window) * 3] - points[i * 3];
    const by = points[(i + window) * 3 + 1] - points[i * 3 + 1];
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la === 0 || lb === 0) continue;
    turn[i] = Math.acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))));
  }
  const corners: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    if (turn[i] < limit) continue;
    // Only the sharpest point of a bend counts.
    let peak = true;
    for (let j = Math.max(1, i - window); j <= Math.min(n - 2, i + window); j++) {
      if (turn[j] > turn[i] || (turn[j] === turn[i] && j < i)) peak = false;
    }
    if (peak) corners.push(i);
  }
  return corners;
}

/**
 * Gaussian smoothing of one run of points between two fixed ones. Beyond each end the
 * run is mirrored through the fixed point, so the ends stay put and keep their direction.
 */
function smoothRun(values: number[], from: number, to: number, sigma: number, out: number[]) {
  const reach = Math.ceil(sigma * 2.5);
  const weights: number[] = [];
  for (let k = -reach; k <= reach; k++) weights.push(Math.exp(-(k * k) / (2 * sigma * sigma)));
  const at = (j: number): number => {
    if (j < from) return 2 * values[from] - values[Math.min(to, 2 * from - j)];
    if (j > to) return 2 * values[to] - values[Math.max(from, 2 * to - j)];
    return values[j];
  };
  for (let i = from + 1; i < to; i++) {
    let sum = 0;
    let wsum = 0;
    for (let k = -reach; k <= reach; k++) {
      const w = weights[k + reach];
      sum += at(i + k) * w;
      wsum += w;
    }
    out[i] = sum / wsum;
  }
}

const round2 = (v: number) => Math.round(v * 100) / 100;
const round3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * A stroke without the wobble. Returns the evenly respaced original (`from`) and the
 * smoothed stroke (`to`); both have the same number of points, so one can be morphed
 * into the other.
 */
export function smoothStroke(
  points: number[],
  level: Exclude<NeatLevel, 'off'>,
  zoom: number,
): { from: number[]; to: number[] } {
  const step = NEAT.stepPx / zoom;
  const from = resample(points, step).map((v, i) => (i % 3 === 2 ? round3(v) : round2(v)));
  const n = from.length / 3;
  if (n < 4) return { from, to: from.slice() };

  const xs = new Array<number>(n);
  const ys = new Array<number>(n);
  const ps = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    xs[i] = from[i * 3];
    ys[i] = from[i * 3 + 1];
    ps[i] = from[i * 3 + 2];
  }
  const window = Math.max(1, Math.round(NEAT.cornerPx / NEAT.stepPx));
  const sigma = NEAT.levels[level].sigmaPx / NEAT.stepPx;
  // Corners are found on a lightly smoothed copy, so jitter is never taken for a corner.
  const roughX = xs.slice();
  const roughY = ys.slice();
  smoothRun(xs, 0, n - 1, 1, roughX);
  smoothRun(ys, 0, n - 1, 1, roughY);
  const rough: number[] = [];
  for (let i = 0; i < n; i++) rough.push(roughX[i], roughY[i], 0);
  const fixed = [0, ...findCorners(rough, window, NEAT.cornerDeg), n - 1];

  const sx = xs.slice();
  const sy = ys.slice();
  const sp = ps.slice();
  for (let r = 0; r < fixed.length - 1; r++) {
    const a = fixed[r];
    const b = fixed[r + 1];
    if (b - a < 2) continue;
    smoothRun(xs, a, b, sigma, sx);
    smoothRun(ys, a, b, sigma, sy);
    smoothRun(ps, a, b, sigma * 2, sp);
  }
  const to = new Array<number>(n * 3);
  for (let i = 0; i < n; i++) {
    to[i * 3] = round2(sx[i]);
    to[i * 3 + 1] = round2(sy[i]);
    to[i * 3 + 2] = round3(Math.min(1, Math.max(0, sp[i])));
  }
  return { from, to };
}

/** Whether a stroke looks like part of a word, rather than a drawing or a highlight. */
export function isWriting(pen: PenKind, points: number[], zoom: number): boolean {
  if (!PENS_THAT_WRITE.includes(pen)) return false;
  const n = points.length / 3;
  if (n < 1) return false;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let length = 0;
  for (let i = 0; i < n; i++) {
    const x = points[i * 3];
    const y = points[i * 3 + 1];
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
    if (i > 0) length += Math.hypot(x - points[i * 3 - 3], y - points[i * 3 - 2]);
  }
  const lim = NEAT.maxWritingPx;
  return (maxX - minX) * zoom <= lim.w && (maxY - minY) * zoom <= lim.h && length * zoom <= lim.length;
}

// ── Words and lines ──────────────────────────────────────────────────────────

/** What a word looks like, measured from its strokes' points. */
export interface WordMetrics {
  /** Middle of the band where most of the ink is (the x-height, roughly). */
  cy: number;
  /** Middle of the word from left to right. */
  cx: number;
  /** Height of that band: the middle half of all ink, about half an x-height. */
  core: number;
  /** Where the letters stand. */
  baseline: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** How far the letters lean right of upright, in radians. */
  slant: number;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function median(values: number[]): number {
  return quantile(
    values.slice().sort((a, b) => a - b),
    0.5,
  );
}

export function wordMetrics(strokes: number[][]): WordMetrics {
  const ys: number[] = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let lean = 0;
  let leanWeight = 0;
  for (const pts of strokes) {
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i];
      const y = pts[i + 1];
      ys.push(y);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      if (i >= 3) {
        let dx = x - pts[i - 3];
        let dy = y - pts[i - 2];
        // Measure every segment going upwards, so up and down strokes agree.
        if (dy > 0) {
          dx = -dx;
          dy = -dy;
        }
        const len = Math.hypot(dx, dy);
        // Only the uprights of letters say how they lean.
        if (len > 0 && Math.abs(dx) < -dy * 0.7) {
          lean += Math.atan2(dx, -dy) * len;
          leanWeight += len;
        }
      }
    }
  }
  ys.sort((a, b) => a - b);
  const q1 = quantile(ys, 0.25);
  const q3 = quantile(ys, 0.75);
  const core = Math.max(q3 - q1, (maxY - minY) * 0.15, 0.5);
  const cy = (q1 + q3) / 2;
  return {
    cy,
    cx: (minX + maxX) / 2,
    core,
    baseline: cy + core,
    minX,
    maxX,
    minY,
    maxY,
    slant: leanWeight > 0 ? lean / leanWeight : 0,
  };
}

/**
 * A change to a word: scaled by `s` and sheared by `shear` about its centre (cx, cy),
 * then moved by (tx, ty).
 */
export interface WordTransform {
  cx: number;
  cy: number;
  s: number;
  shear: number;
  tx: number;
  ty: number;
}

export const IDENTITY: WordTransform = { cx: 0, cy: 0, s: 1, shear: 0, tx: 0, ty: 0 };

export function isIdentity(t: WordTransform): boolean {
  return t.s === 1 && t.shear === 0 && t.tx === 0 && t.ty === 0;
}

export function transformPoint(t: WordTransform, x: number, y: number): [number, number] {
  const dx = x - t.cx;
  const dy = y - t.cy;
  return [t.cx + t.s * (dx - dy * t.shear) + t.tx, t.cy + t.s * dy + t.ty];
}

export function applyTransform(points: number[], t: WordTransform): number[] {
  const out = points.slice();
  for (let i = 0; i < out.length; i += 3) {
    const [x, y] = transformPoint(t, out[i], out[i + 1]);
    out[i] = round2(x);
    out[i + 1] = round2(y);
  }
  return out;
}

/** What a word's measurements become after a transform. */
export function transformMetrics(m: WordMetrics, t: WordTransform): WordMetrics {
  const [, cy] = transformPoint(t, m.cx, m.cy);
  const [minX] = transformPoint(t, m.minX, m.cy);
  const [maxX] = transformPoint(t, m.maxX, m.cy);
  const [, minY] = transformPoint(t, m.cx, m.minY);
  const [, maxY] = transformPoint(t, m.cx, m.maxY);
  const core = m.core * t.s;
  return {
    cy,
    cx: (minX + maxX) / 2,
    core,
    baseline: cy + core,
    minX,
    maxX,
    minY,
    maxY,
    slant: m.slant + Math.atan(t.shear),
  };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export interface PolishOptions {
  level: NeatLevel;
  /** On ruled paper, words settle onto the rules. */
  ruled: boolean;
}

/**
 * How to change the newest word of a line (the last in `line`) so it matches the words
 * written before it. The earlier words are taken as they are; with none before it, a word
 * is only settled onto its rule (on ruled paper) and otherwise left alone.
 */
export function polishLine(line: WordMetrics[], opts: PolishOptions): WordTransform {
  if (opts.level === 'off' || line.length === 0) return IDENTITY;
  const word = line[line.length - 1];
  const before = line.slice(0, -1);
  const k = NEAT.levels[opts.level].k;
  const t: WordTransform = { ...IDENTITY, cx: word.cx, cy: word.cy };

  const targetCore = before.length ? median(before.map((w) => w.core)) : word.core;

  // Size: towards the line's usual height.
  if (before.length) {
    t.s = clamp(1 + k * (targetCore / word.core - 1), NEAT.scale[0], NEAT.scale[1]);
  }

  // Slant: towards the line's usual lean.
  if (before.length) {
    const maxSlant = (NEAT.maxSlantDeg * Math.PI) / 180;
    const target = median(before.map((w) => w.slant));
    const change = clamp(k * (target - word.slant), -maxSlant, maxSlant);
    t.shear = Math.tan(change);
  }

  // Level: the baseline moves towards the line's (or the nearest rule).
  const baselineAfter = word.cy + (word.baseline - word.cy) * t.s;
  const lineBaseline = before.length ? median(before.map((w) => w.baseline)) : word.baseline;
  const targetBaseline = opts.ruled
    ? Math.round(lineBaseline / NEAT.ruleStep) * NEAT.ruleStep
    : lineBaseline;
  const shiftCap = NEAT.maxShift * targetCore;
  t.ty = clamp(k * (targetBaseline - baselineAfter), -shiftCap, shiftCap);
  if (opts.ruled && before.length === 0) {
    // The first word on a rule sets the line; it goes all the way to its rule.
    t.ty = clamp(targetBaseline - baselineAfter, -shiftCap, shiftCap);
  }

  // Spacing: the gap to the previous word moves towards the line's usual gap.
  if (before.length) {
    const prev = before[before.length - 1];
    const leftAfter = word.cx + (word.minX - word.cx) * t.s;
    const gap = leftAfter - prev.maxX;
    const gaps: number[] = [];
    for (let i = 1; i < before.length; i++) gaps.push(before[i].minX - before[i - 1].maxX);
    const minGap = NEAT.minGap * targetCore;
    const slideCap = NEAT.maxSlide * targetCore;
    if (gaps.length) {
      const target = Math.max(minGap, median(gaps));
      t.tx = clamp(k * (target - gap), -slideCap, slideCap);
    }
    // Never closer to the previous word than the smallest gap allowed.
    if (gap + t.tx < minGap) t.tx = Math.min(slideCap, minGap - gap);
  }

  const round = (v: number) => Math.round(v * 1000) / 1000;
  t.s = round(t.s);
  t.shear = round(t.shear);
  t.tx = round(t.tx);
  t.ty = round(t.ty);
  return t;
}

// ── Following the writing ────────────────────────────────────────────────────

/** A stroke that has been added to the page, as the word finder sees it. */
export interface WrittenStroke {
  id: string;
  points: number[];
  /** When it lifted, in ms. */
  t: number;
}

/** A finished word, ready to be polished. */
export interface FinishedWord {
  ids: string[];
  /** The words before it on the same line, as they are now. */
  line: WordMetrics[];
}

/** How long the pen may rest before the word in progress counts as finished, in ms. */
export const WORD_PAUSE_MS = 650;
/** After this long, the next stroke starts a new line. */
const LINE_PAUSE_MS = 6000;

interface Word {
  ids: string[];
  strokes: number[][];
  m: WordMetrics;
  t: number;
}

/**
 * Finds words as they are written: strokes close together, one after another, form a
 * word; words side by side on one level form a line. It only reads geometry and time.
 */
export class WordFinder {
  private word: Word | null = null;
  private line: { ids: string[]; m: WordMetrics }[] = [];
  private lastT = 0;

  /** Forget everything: the next stroke starts a new line. */
  reset(): void {
    this.word = null;
    this.line = [];
  }

  /** The word in progress, if any. */
  get pending(): boolean {
    return this.word !== null;
  }

  /**
   * A writing stroke has been added. Returns the word it finished, if it started a new
   * one; that word should be polished now.
   */
  add(stroke: WrittenStroke): FinishedWord | null {
    const sm = wordMetrics([stroke.points]);
    const word = this.word;
    let finished: FinishedWord | null = null;

    if (word) {
      const h = Math.max(word.m.core, this.lineCore() ?? 0) * 2;
      const inBand = sm.maxY > word.m.cy - h * 1.6 && sm.minY < word.m.cy + h * 1.6;
      const gap = sm.minX - word.m.maxX;
      const recent = stroke.t - word.t < 1500;
      if (inBand && recent && gap < h * 0.7) {
        word.ids.push(stroke.id);
        word.strokes.push(stroke.points);
        word.m = wordMetrics(word.strokes);
        word.t = stroke.t;
        this.lastT = stroke.t;
        return null;
      }
      finished = this.finish();
      if (!(inBand && gap > 0 && gap < h * 4)) this.line = [];
    } else if (this.line.length) {
      const last = this.line[this.line.length - 1].m;
      const h = (this.lineCore() ?? last.core) * 2;
      const inBand = sm.maxY > last.cy - h * 1.6 && sm.minY < last.cy + h * 1.6;
      const gap = sm.minX - last.maxX;
      if (inBand && gap < 0 && sm.minX > last.minX) {
        // A late dot or cross on the last word: part of it, but it is already polished.
        this.lastT = stroke.t;
        return null;
      }
      if (!inBand || gap < 0 || gap > h * 4 || stroke.t - this.lastT > LINE_PAUSE_MS) {
        this.line = [];
      }
    }

    this.word = { ids: [stroke.id], strokes: [stroke.points], m: sm, t: stroke.t };
    this.lastT = stroke.t;
    return finished;
  }

  /** The pen has rested: the word in progress is finished. */
  finishPending(): FinishedWord | null {
    return this.word ? this.finish() : null;
  }

  /** A finished word has been polished; this is how it now measures. */
  settle(ids: string[], m: WordMetrics): void {
    const entry = this.line.find((w) => w.ids[0] === ids[0]);
    if (entry) entry.m = m;
  }

  private finish(): FinishedWord | null {
    const word = this.word;
    this.word = null;
    if (!word) return null;
    const line = this.line.map((w) => w.m);
    this.line.push({ ids: word.ids, m: word.m });
    return { ids: word.ids, line };
  }

  private lineCore(): number | null {
    return this.line.length ? median(this.line.map((w) => w.m.core)) : null;
  }
}
