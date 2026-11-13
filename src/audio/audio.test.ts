import { describe, expect, it } from 'vitest';
import { Arbiter } from '../engine/input/arbiter';
import { DEFAULT_PAPER, defaultPaper } from '../engine/pens';
import { GRAINS, MIN_GAP_MS, nextTick, type TickState } from './haptics';
import {
  loudness,
  makeSurface,
  RECIPES,
  seeded,
  sizePitch,
  textureRate,
  type Voice,
} from './inkSound';

const VOICES: Voice[] = ['fountain', 'fineliner', 'pencil', 'marker', 'highlighter', 'eraser'];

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

describe('pen sounds', () => {
  const crest = (data: Float32Array) => {
    let peak = 0;
    let sum = 0;
    for (const v of data) {
      peak = Math.max(peak, Math.abs(v));
      sum += v * v;
    }
    return peak / Math.sqrt(sum / data.length);
  };
  const surfaceOf = (voice: Voice) => makeSurface(RECIPES[voice].surface, 8000, 1, seeded(7));

  it('makes a clean texture loop for every tool', () => {
    for (const voice of VOICES) {
      const data = surfaceOf(voice);
      expect(data.length).toBe(8000);
      let peak = 0;
      for (const v of data) {
        expect(Number.isFinite(v)).toBe(true);
        peak = Math.max(peak, Math.abs(v));
      }
      expect(peak).toBeLessThanOrEqual(1);
      expect(peak).toBeGreaterThan(0.9);
    }
  });

  it('gives each tool its own character', () => {
    // Graphite grit is spiky; wet felt is smooth.
    expect(crest(surfaceOf('pencil'))).toBeGreaterThan(crest(surfaceOf('marker')) * 1.3);
    const bands = new Set(VOICES.map((v) => RECIPES[v].freq));
    expect(bands.size).toBe(VOICES.length);
    // Felt tips swell and fade more slowly than hard tips.
    expect(RECIPES.marker.attack).toBeGreaterThan(RECIPES.pencil.attack);
  });

  it('stays soft', () => {
    for (const voice of VOICES) {
      expect(RECIPES[voice].level).toBeGreaterThan(0);
      expect(RECIPES[voice].level).toBeLessThanOrEqual(0.15);
    }
    expect(RECIPES.fineliner.level).toBeLessThan(RECIPES.pencil.level);
  });

  it('runs the texture faster for faster strokes and lowers bigger tips', () => {
    const r = RECIPES.pencil.rate;
    expect(textureRate(0, r)).toBe(r[0]);
    expect(textureRate(5, r)).toBe(r[1]);
    expect(sizePitch('marker', 26)).toBeLessThan(1);
    expect(sizePitch('marker', undefined)).toBe(1);
    expect(sizePitch('eraser', 40)).toBe(1);
  });

  it('makes the same surface from the same seed', () => {
    const a = makeSurface(RECIPES.pencil.surface, 4000, 0.25, seeded(3));
    const b = makeSurface(RECIPES.pencil.surface, 4000, 0.25, seeded(3));
    expect(Array.from(a)).toEqual(Array.from(b));
  });
});

describe('writing haptics', () => {
  const fresh: TickState = { travelled: 0, lastAt: -Infinity };
  const pencil = GRAINS.pencil;

  it('ticks once the tip has crossed a grain', () => {
    expect(nextTick(fresh, pencil, pencil.spacing - 1, 10, 100).fire).toBe(false);
    const step = nextTick(fresh, pencil, pencil.spacing + 1, 10, 100);
    expect(step.fire).toBe(true);
    expect(step.state.lastAt).toBe(100);
    expect(step.state.travelled).toBeLessThan(pencil.spacing);
  });

  it('never ticks closer together than the minimum gap', () => {
    const first = nextTick(fresh, pencil, 20, 10, 100);
    expect(first.fire).toBe(true);
    expect(nextTick(first.state, pencil, 20, 10, 100 + MIN_GAP_MS - 1).fire).toBe(false);
    expect(nextTick(first.state, pencil, 20, 10, 100 + MIN_GAP_MS).fire).toBe(true);
  });

  it('stays still while the tip rests or creeps', () => {
    expect(nextTick(fresh, pencil, 0, 16, 100).fire).toBe(false);
    expect(nextTick({ travelled: 6.9, lastAt: 0 }, pencil, 0.5, 16, 100).fire).toBe(false);
  });

  it('ticks felt tips less often than a pencil', () => {
    expect(GRAINS.marker.spacing).toBeGreaterThan(GRAINS.pencil.spacing);
    expect(GRAINS.highlighter.pulse).toBeLessThanOrEqual(GRAINS.pencil.pulse);
  });
});

describe('new note paper', () => {
  it('is the light paper where the system theme is unknown', () => {
    expect(defaultPaper()).toEqual(DEFAULT_PAPER);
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
