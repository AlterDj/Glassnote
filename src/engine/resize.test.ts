import { describe, expect, it } from 'vitest';
import { cornerScale, handlePoint, oppositeOf, resizeBox, stretchable } from './resize';
import type { Box } from './types';

const box: Box = { cx: 100, cy: 100, w: 100, h: 50, rotation: 0 };
const free = { keepAspect: false, fromCentre: false };

describe('dragging a handle', () => {
  it('moves only its own side, keeping the opposite one', () => {
    const r = resizeBox(box, 'e', 200, 999, free);
    expect(r.w).toBeCloseTo(150);
    expect(r.h).toBe(50);
    expect(r.cx - r.w / 2).toBeCloseTo(50);
    expect(r.cy).toBe(100);
  });

  it('moves two sides from a corner, the far corner staying put', () => {
    const r = resizeBox(box, 'nw', 30, 55, free);
    expect(r.cx + r.w / 2).toBeCloseTo(150);
    expect(r.cy + r.h / 2).toBeCloseTo(125);
    expect(r.w).toBeCloseTo(120);
    expect(r.h).toBeCloseTo(70);
  });

  it('keeps the proportions when asked', () => {
    const r = resizeBox(box, 'se', 250, 130, { keepAspect: true, fromCentre: false });
    expect(r.w / r.h).toBeCloseTo(2);
    expect(r.w).toBeCloseTo(200);
  });

  it('grows about the middle with Alt', () => {
    const r = resizeBox(box, 'e', 170, 100, { keepAspect: false, fromCentre: true });
    expect(r.cx).toBeCloseTo(100);
    expect(r.w).toBeCloseTo(140);
  });

  it('never turns inside out', () => {
    const r = resizeBox(box, 'e', -500, 100, free);
    expect(r.w).toBeGreaterThan(0);
    expect(r.cx - r.w / 2).toBeCloseTo(50);
  });

  it('follows a turned box along its own sides', () => {
    const turned = { ...box, rotation: Math.PI / 2 };
    const e = handlePoint(turned, 'e');
    expect(e.x).toBeCloseTo(100);
    expect(e.y).toBeCloseTo(150);
    const r = resizeBox(turned, 'e', 100, 170, free);
    expect(r.w).toBeCloseTo(120);
    const w = handlePoint(r, 'w');
    expect(w.x).toBeCloseTo(100);
    expect(w.y).toBeCloseTo(50);
  });
});

describe('scaling evenly from a corner', () => {
  it('scales about the opposite corner', () => {
    const start = handlePoint(box, 'se');
    const s = cornerScale(box, 'se', start, { x: start.x + 50, y: start.y + 25 }, false);
    expect(s.scale).toBeCloseTo(1.5);
    expect(s.ox).toBeCloseTo(50);
    expect(s.oy).toBeCloseTo(75);
    expect(oppositeOf('se')).toBe('nw');
  });

  it('about the middle with Alt', () => {
    const start = handlePoint(box, 'ne');
    const s = cornerScale(box, 'ne', start, { x: 175, y: 62.5 }, true);
    expect(s.ox).toBe(100);
    expect(s.scale).toBeCloseTo(1.5);
  });
});

describe('what can stretch', () => {
  it('boxes, notes and pictures stretch; lines and ink only scale', () => {
    const shape = { id: 'a', type: 'shape' as const, kind: 'rect' as const, color: 'ink', size: 2, ...box };
    expect(stretchable(shape)).toBe(true);
    expect(stretchable({ ...shape, kind: 'arrow' })).toBe(false);
    expect(stretchable({ id: 's', type: 'stroke', pen: 'fineliner', color: 'ink', size: 2, points: [] })).toBe(false);
  });
});
