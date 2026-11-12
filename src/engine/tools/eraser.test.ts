import { describe, expect, it } from 'vitest';
import { strokePathData } from '../ink/outline';
import { PENS, resolveColor } from '../pens';
import type { PenKind, StrokeElement } from '../types';
import { erasePartial, strokeHit } from './eraser';

/** A horizontal line from x=0 to x=100 at y=0, one point every `spacing` units. */
function line(spacing = 10, size = 2): StrokeElement {
  const points: number[] = [];
  for (let x = 0; x <= 100; x += spacing) points.push(x, 0, 0.5);
  return { id: 'line', type: 'stroke', pen: 'fineliner', color: '#000000', size, points };
}

const xs = (el: StrokeElement) => el.points.filter((_, i) => i % 3 === 0);

describe('whole-stroke eraser', () => {
  it('hits a stroke the eraser touches', () => {
    expect(strokeHit(line(), 50, 3, 50, 3, 4)).toBe(true);
  });

  it('misses a stroke that is out of reach', () => {
    expect(strokeHit(line(), 50, 20, 60, 20, 4)).toBe(false);
  });

  it('hits when a fast swipe crosses the stroke between samples', () => {
    expect(strokeHit(line(), 50, -40, 50, 40, 1)).toBe(true);
  });

  it('hits between sparse points of a stroke drawn zoomed far out', () => {
    expect(strokeHit(line(100), 50, 1, 50, 1, 3)).toBe(true);
  });

  it('counts the width of the ink', () => {
    expect(strokeHit(line(10, 2), 50, 6, 50, 6, 4)).toBe(false);
    expect(strokeHit(line(10, 20), 50, 6, 50, 6, 4)).toBe(true);
  });

  it('hits a single dot', () => {
    const dot: StrokeElement = { ...line(), points: [5, 5, 0.5] };
    expect(strokeHit(dot, 0, 5, 10, 5, 2)).toBe(true);
    expect(strokeHit(dot, 0, 30, 10, 30, 2)).toBe(false);
  });
});

describe('precise eraser', () => {
  it('leaves a stroke it does not touch alone', () => {
    expect(erasePartial(line(), 50, 30, 8)).toBeNull();
  });

  it('cuts a hole and trims both pieces to the edge of the eraser', () => {
    const pieces = erasePartial(line(), 50, 0, 8)!;
    expect(pieces).toHaveLength(2);
    const [left, right] = pieces;
    expect(xs(left)[0]).toBe(0);
    expect(xs(left).at(-1)).toBeCloseTo(42);
    expect(xs(right)[0]).toBeCloseTo(58);
    expect(xs(right).at(-1)).toBe(100);
  });

  it('gives each piece a new id and keeps the pen, colour and size', () => {
    const original = line();
    const pieces = erasePartial(original, 50, 0, 8)!;
    const ids = new Set([original.id, ...pieces.map((p) => p.id)]);
    expect(ids.size).toBe(3);
    for (const p of pieces) {
      expect(p.pen).toBe(original.pen);
      expect(p.color).toBe(original.color);
      expect(p.size).toBe(original.size);
    }
  });

  it('shortens a stroke when rubbing its end', () => {
    const pieces = erasePartial(line(), 100, 0, 15)!;
    expect(pieces).toHaveLength(1);
    expect(xs(pieces[0]).at(-1)).toBeCloseTo(85);
  });

  it('cuts through a long segment whose end points are both outside the eraser', () => {
    const pieces = erasePartial(line(100), 50, 0, 5)!;
    expect(pieces).toHaveLength(2);
    expect(xs(pieces[0])).toEqual([0, 45]);
    expect(xs(pieces[1])).toEqual([55, 100]);
  });

  it('carries pressure across the cut', () => {
    const el: StrokeElement = { ...line(), points: [0, 0, 0.2, 100, 0, 0.8] };
    const [left] = erasePartial(el, 50, 0, 10)!;
    expect(left.points.at(-1)).toBeCloseTo(0.2 + 0.6 * 0.4);
  });

  it('removes a stroke entirely when the eraser covers it', () => {
    expect(erasePartial(line(), 50, 0, 80)).toEqual([]);
  });

  it('removes a dot only when it is inside the eraser', () => {
    const dot: StrokeElement = { ...line(), points: [5, 5, 0.5] };
    expect(erasePartial(dot, 5, 5, 3)).toEqual([]);
    expect(erasePartial(dot, 40, 5, 3)).toBeNull();
  });
});

describe('pens', () => {
  const wave = (pen: PenKind) => {
    const points: number[] = [];
    for (let i = 0; i <= 30; i++) points.push(i * 4, Math.sin(i / 4) * 10, 0.2 + (i % 5) * 0.15);
    return strokePathData({ pen, size: PENS[pen].defaultSize, points });
  };

  it('every pen produces a valid outline', () => {
    for (const pen of Object.keys(PENS) as PenKind[]) {
      const d = wave(pen);
      expect(d.startsWith('M')).toBe(true);
      expect(d.endsWith('Z')).toBe(true);
      expect(d).not.toContain('NaN');
    }
  });

  it('keeps every default size inside its own range', () => {
    for (const spec of Object.values(PENS)) {
      expect(spec.defaultSize).toBeGreaterThanOrEqual(spec.minSize);
      expect(spec.defaultSize).toBeLessThanOrEqual(spec.maxSize);
    }
  });

  it('resolves automatic ink against the paper and leaves fixed colours alone', () => {
    expect(resolveColor('ink', false)).toBe('#1b1b1f');
    expect(resolveColor('ink', true)).toBe('#f4f4f6');
    expect(resolveColor('#2358d8', true)).toBe('#2358d8');
  });
});
