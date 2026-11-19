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
    /**
     * `k`: how far a word moves towards the line (0–1). `maxMove`: the most it may move
     * up or down, in x-heights, so nothing ever jumps. `scale`: the most it may shrink or grow.
     */
    gentle: { sigmaPx: 2, k: 0.6, maxMove: 0.35, scale: [0.9, 1.12] as const },
    strong: { sigmaPx: 3.5, k: 0.95, maxMove: 0.6, scale: [0.85, 1.18] as const },
  },
  /** Points are respaced this far apart along the stroke, in screen px. */
  stepPx: 1.5,
  /** A turn sharper than this, measured over `cornerPx` either side, is a corner. */
  cornerDeg: 50,
  cornerPx: 6,
  /** A stroke bigger than this on screen is a drawing, not lettering. */
  maxWritingPx: { w: 600, h: 140, length: 1500 },
  maxSlantDeg: 12,
  /** Slant is only corrected when a word leans this much more or less than the line. */
  slantDeadDeg: 4,
  /** Largest move sideways, in x-heights. */
  maxSlide: 0.5,
  /** Words are never pushed closer than this, in x-heights. */
  minGap: 0.3,
  /** Word finding: a word gap is at least this many x-heights… */
  wordGap: 0.55,
  /** …and at least this many times the usual gap between strokes inside words. */
  wordGapVsLetters: 2.5,
  /** A stroke smaller than this many x-heights is a mark: a dot, an umlaut, a cross. */
  markSize: 0.4,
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
  /** Middle of the lowercase body, between the baseline and the x-height line. */
  cy: number;
  /** Middle of the word from left to right. */
  cx: number;
  /** Half the x-height (kept for callers that think in half-heights). */
  core: number;
  /** Height of a lowercase letter such as x, measured from the letters themselves. */
  xHeight: number;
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

/**
 * The points where a stroke turns from going down to going up (`bottoms`, which sit on
 * the baseline or a descender) and from up to down (`tops`, on the x-height line, an
 * ascender or a capital). Turns smaller than `noise` are ignored.
 */
function turningPoints(pts: number[], noise: number, bottoms: number[], tops: number[]): void {
  const n = pts.length / 3;
  if (n < 2) return;
  let dir = 0;
  let extreme = pts[1];
  for (let i = 1; i < n; i++) {
    const y = pts[i * 3 + 1];
    if (dir >= 0 && y > extreme) {
      extreme = y;
      dir = 1;
    } else if (dir <= 0 && y < extreme) {
      extreme = y;
      dir = -1;
    } else if (dir === 1 && extreme - y > noise) {
      bottoms.push(extreme);
      extreme = y;
      dir = -1;
    } else if (dir === -1 && y - extreme > noise) {
      tops.push(extreme);
      extreme = y;
      dir = 1;
    }
  }
  // The stroke's ends count too: a stroke that ends going down ends on a bottom.
  if (dir === 1) bottoms.push(extreme);
  else if (dir === -1) tops.push(extreme);
  const first = pts[1];
  const second = pts[4] ?? first;
  if (second < first) bottoms.push(first);
  else if (second > first) tops.push(first);
}

/** The typical value of a group, ignoring the few that stray far from it. */
function settled(values: number[], span: number): number {
  const m = median(values);
  const near = values.filter((v) => Math.abs(v - m) <= span);
  return near.length ? near.reduce((a, b) => a + b, 0) / near.length : m;
}

export function wordMetrics(strokes: number[][]): WordMetrics {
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
  const height = Math.max(maxY - minY, 0.5);

  // Where the letters turn: most bottoms sit on the baseline, most tops on the x-height
  // line. Descenders, ascenders and capitals are the few that stray, and are left out.
  const bottoms: number[] = [];
  const tops: number[] = [];
  for (const pts of strokes) turningPoints(pts, height * 0.06, bottoms, tops);
  let baseline = maxY;
  let xLine = minY;
  if (bottoms.length && tops.length) {
    baseline = settled(bottoms, height * 0.18);
    // Tops above the baseline only; a top sitting on the baseline is a turn inside a stroke.
    const above = tops.filter((y) => y < baseline - height * 0.15);
    if (above.length) xLine = settled(above, height * 0.18);
  }
  let xHeight = baseline - xLine;
  // Never trust a measurement that leaves almost nothing (a dot) or more than all the ink.
  xHeight = Math.min(Math.max(xHeight, height * 0.3, 0.5), height);
  if (baseline > maxY || baseline < minY + xHeight * 0.5) baseline = maxY;
  const cy = baseline - xHeight / 2;
  return {
    cy,
    cx: (minX + maxX) / 2,
    core: xHeight / 2,
    xHeight,
    baseline,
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
  const [, baseline] = transformPoint(t, m.cx, m.baseline);
  const [minX] = transformPoint(t, m.minX, m.cy);
  const [maxX] = transformPoint(t, m.maxX, m.cy);
  const [, minY] = transformPoint(t, m.cx, m.minY);
  const [, maxY] = transformPoint(t, m.cx, m.maxY);
  const xHeight = m.xHeight * t.s;
  return {
    cy,
    cx: (minX + maxX) / 2,
    core: xHeight / 2,
    xHeight,
    baseline,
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
  /**
   * Where the rules are, when they are not the canvas's even ruling (a page's own lines):
   * the rule nearest a height. Takes the place of `ruled`.
   */
  rule?: (y: number) => number;
}

/**
 * How to change the newest word of a line (the last in `line`) so it matches the words
 * written before it. The line's model is the typical level, letter height, lean and gap
 * of every word already placed on it. Each word moves part of the way there, and never
 * by more than a fraction of an x-height, so the line evens out without anything jumping.
 * The first word on a line is only settled onto its rule (on ruled paper).
 */
export function polishLine(line: WordMetrics[], opts: PolishOptions): WordTransform {
  if (opts.level === 'off' || line.length === 0) return IDENTITY;
  const level = NEAT.levels[opts.level];
  const word = line[line.length - 1];
  const before = line.slice(0, -1);
  const k = level.k;
  const t: WordTransform = { ...IDENTITY, cx: word.cx, cy: word.cy };

  const lineX = before.length ? median(before.map((w) => w.xHeight)) : word.xHeight;

  // Size: towards the line's letter height.
  if (before.length) {
    t.s = clamp(1 + k * (lineX / word.xHeight - 1), level.scale[0], level.scale[1]);
  }

  // Slant: only a clear difference is corrected, so letters are not bent for nothing.
  if (before.length) {
    const dead = (NEAT.slantDeadDeg * Math.PI) / 180;
    const maxSlant = (NEAT.maxSlantDeg * Math.PI) / 180;
    const diff = median(before.map((w) => w.slant)) - word.slant;
    if (Math.abs(diff) > dead) {
      const change = clamp(k * (diff - Math.sign(diff) * dead), -maxSlant, maxSlant);
      t.shear = Math.tan(change);
    }
  }

  // Level: the baseline moves towards the line's (or its rule's), never too far at once.
  const baselineAfter = word.cy + (word.baseline - word.cy) * t.s;
  const lineBaseline = before.length ? median(before.map((w) => w.baseline)) : word.baseline;
  const ruled = !!opts.rule || opts.ruled;
  const targetBaseline = opts.rule
    ? opts.rule(lineBaseline)
    : opts.ruled
      ? Math.round(lineBaseline / NEAT.ruleStep) * NEAT.ruleStep
      : lineBaseline;
  const shiftCap = level.maxMove * lineX;
  // The first word on a rule sets the line, so it goes all the way to its rule.
  const pull = ruled && before.length === 0 ? 1 : k;
  t.ty = clamp(pull * (targetBaseline - baselineAfter), -shiftCap * (pull === 1 ? 1.5 : 1), shiftCap * (pull === 1 ? 1.5 : 1));

  // Spacing: the gap to the previous word moves towards the line's usual gap.
  if (before.length) {
    const prev = before[before.length - 1];
    const leftAfter = word.cx + (word.minX - word.cx) * t.s;
    const gap = leftAfter - prev.maxX;
    const gaps: number[] = [];
    for (let i = 1; i < before.length; i++) gaps.push(before[i].minX - before[i - 1].maxX);
    const minGap = NEAT.minGap * lineX;
    const slideCap = NEAT.maxSlide * lineX;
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
 *
 * Distances are measured in the line's x-height, so tall capitals and ascenders don't
 * stretch them. The gap that separates words adapts to the writer: it is some way larger
 * than the gaps they leave between strokes inside a word. Dots, umlauts and crosses added
 * a little later still belong to the word they sit on.
 */
export class WordFinder {
  private word: Word | null = null;
  private line: { ids: string[]; m: WordMetrics }[] = [];
  /** Gaps seen between strokes inside words on this line. */
  private letterGaps: number[] = [];
  private lastT = 0;

  /** Forget everything: the next stroke starts a new line. */
  reset(): void {
    this.word = null;
    this.line = [];
    this.letterGaps = [];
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
    const x = this.xHeight(word?.m);
    const size = Math.max(sm.maxX - sm.minX, sm.maxY - sm.minY);
    const mark = x !== null && size < x * NEAT.markSize;
    let finished: FinishedWord | null = null;

    if (word && x !== null) {
      const inBand = this.inBand(sm, word.m, x);
      const gap = sm.minX - word.m.maxX;
      const recent = stroke.t - word.t < 1500;
      const overlaps = sm.minX < word.m.maxX + x * 0.1;
      const joins =
        inBand &&
        (overlaps ||
          (mark && sm.minX < word.m.maxX + x * 0.5) ||
          (recent && gap < this.wordGap(x)));
      if (joins) {
        if (gap > 0 && !mark) this.letterGaps.push(gap);
        word.ids.push(stroke.id);
        word.strokes.push(stroke.points);
        // A mark is part of the word but says nothing about its letters' size or level.
        if (!mark) word.m = wordMetrics(word.strokes.filter((_, i) => i === 0 || !this.isMark(word.strokes[i], x)));
        else word.m = { ...word.m, minX: Math.min(word.m.minX, sm.minX), maxX: Math.max(word.m.maxX, sm.maxX) };
        word.t = stroke.t;
        this.lastT = stroke.t;
        return null;
      }
      finished = this.finish();
      if (!(inBand && gap > 0 && gap < x * 6)) this.resetLine();
    } else if (this.line.length && x !== null) {
      const last = this.line[this.line.length - 1].m;
      const inBand = this.inBand(sm, last, x);
      const gap = sm.minX - last.maxX;
      if (inBand && (mark ? gap < x * 0.5 : gap < 0) && sm.maxX > last.minX) {
        // A late dot, umlaut or cross on the last word: part of it, already placed.
        this.lastT = stroke.t;
        return null;
      }
      if (!inBand || gap < 0 || gap > x * 6 || stroke.t - this.lastT > LINE_PAUSE_MS) {
        this.resetLine();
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

  private resetLine(): void {
    this.line = [];
    this.letterGaps = [];
  }

  /** The line's x-height, or the word's own while the line has nothing placed yet. */
  private xHeight(m: WordMetrics | undefined): number | null {
    if (this.line.length) return median(this.line.map((w) => w.m.xHeight));
    return m ? m.xHeight : null;
  }

  /** How wide a gap must be to separate words, for this writer, on this line. */
  private wordGap(x: number): number {
    const letters = this.letterGaps.length >= 2 ? median(this.letterGaps) * NEAT.wordGapVsLetters : 0;
    return Math.min(x * 1.4, Math.max(x * NEAT.wordGap, letters));
  }

  /** Whether a stroke sits on the same line as a word: from well above it to just below. */
  private inBand(s: WordMetrics, w: WordMetrics, x: number): boolean {
    const top = w.baseline - x * 2.2;
    const bottom = w.baseline + x * 1.2;
    return s.maxY > top && s.minY < bottom;
  }

  private isMark(points: number[], x: number): boolean {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < points.length; i += 3) {
      minX = Math.min(minX, points[i]);
      maxX = Math.max(maxX, points[i]);
      minY = Math.min(minY, points[i + 1]);
      maxY = Math.max(maxY, points[i + 1]);
    }
    return Math.max(maxX - minX, maxY - minY) < x * NEAT.markSize;
  }
}
