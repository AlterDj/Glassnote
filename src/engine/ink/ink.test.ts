import { describe, expect, it } from 'vitest';
import { strokePathData } from './outline';
import { StrokeBuilder } from './strokeBuilder';

/** Draw a straight horizontal line at a constant speed (px/ms), sampled every `dtMs`. */
function drawLine(speed: number, dtMs: number, zoom = 1, lengthPx = 400) {
  const b = new StrokeBuilder(zoom);
  const steps = Math.round(lengthPx / (speed * dtMs));
  for (let i = 0; i <= steps; i++) b.add((i * speed * dtMs) / zoom, 0, i * dtMs);
  return b;
}

const lastPressure = (b: StrokeBuilder) => b.points[b.points.length - 1];

describe('StrokeBuilder', () => {
  it('stores points as flat x, y, pressure triples', () => {
    const b = new StrokeBuilder(1);
    b.add(10, 20, 0);
    b.add(15, 20, 8);
    expect(b.count).toBe(2);
    expect(b.points.length).toBe(6);
    expect(b.points.slice(0, 2)).toEqual([10, 20]);
  });

  it('makes slow strokes heavier than fast ones', () => {
    const slow = lastPressure(drawLine(0.2, 8));
    const fast = lastPressure(drawLine(2.5, 8));
    expect(slow).toBeGreaterThan(0.7);
    expect(fast).toBeLessThan(0.2);
  });

  it('gives the same weight at different touch sampling rates', () => {
    const at60 = lastPressure(drawLine(0.8, 1000 / 60));
    const at240 = lastPressure(drawLine(0.8, 1000 / 240));
    expect(at60).toBeCloseTo(at240, 1);
  });

  it('gives the same weight at different zoom levels', () => {
    const z1 = lastPressure(drawLine(0.8, 8, 1));
    const z4 = lastPressure(drawLine(0.8, 8, 4));
    expect(z1).toBeCloseTo(z4, 2);
  });

  it('drops samples that barely moved', () => {
    const b = new StrokeBuilder(1);
    expect(b.add(0, 0, 0)).toBe(true);
    expect(b.add(0.2, 0.1, 4)).toBe(false);
    expect(b.add(3, 0, 8)).toBe(true);
    expect(b.count).toBe(2);
  });

  it('uses real pen pressure when the hardware reports it', () => {
    const b = new StrokeBuilder(1);
    b.add(0, 0, 0, 0.3);
    b.add(50, 0, 5, 0.82);
    expect(b.points[2]).toBe(0.3);
    expect(b.points[5]).toBe(0.82);
  });
});

describe('stroke outline', () => {
  it('produces a closed path for a line', () => {
    const d = strokePathData({ points: drawLine(0.6, 8).points, size: 3, pen: 'fountain' });
    expect(d.startsWith('M')).toBe(true);
    expect(d.endsWith('Z')).toBe(true);
    expect(d).not.toContain('NaN');
  });

  it('produces a visible dot for a single tap', () => {
    const d = strokePathData({ points: [50, 50, 0.5], size: 3, pen: 'fountain' });
    expect(d.length).toBeGreaterThan(20);
    expect(d).not.toContain('NaN');
  });
});
