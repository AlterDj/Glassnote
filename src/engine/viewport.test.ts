import { describe, expect, it } from 'vitest';
import {
  MAX_ZOOM,
  MIN_ZOOM,
  fitBounds,
  lerpCamera,
  panBy,
  screenToWorld,
  worldToScreen,
  zoomAt,
  type Camera,
} from './viewport';

describe('viewport', () => {
  const cam: Camera = { x: 120, y: -40, zoom: 2.5 };

  it('round-trips between screen and world space', () => {
    const w = screenToWorld(cam, 300, 500);
    const s = worldToScreen(cam, w.x, w.y);
    expect(s.x).toBeCloseTo(300);
    expect(s.y).toBeCloseTo(500);
  });

  it('pans so content follows the finger', () => {
    const before = worldToScreen(cam, 200, 200);
    const after = worldToScreen(panBy(cam, 30, -12), 200, 200);
    expect(after.x - before.x).toBeCloseTo(30);
    expect(after.y - before.y).toBeCloseTo(-12);
  });

  it('keeps the point under the fingers fixed while zooming', () => {
    const anchor = screenToWorld(cam, 180, 420);
    const zoomed = zoomAt(cam, 180, 420, 1.7);
    const s = worldToScreen(zoomed, anchor.x, anchor.y);
    expect(zoomed.zoom).toBeCloseTo(4.25);
    expect(s.x).toBeCloseTo(180);
    expect(s.y).toBeCloseTo(420);
  });

  it('clamps zoom to its limits', () => {
    expect(zoomAt(cam, 0, 0, 1000).zoom).toBe(MAX_ZOOM);
    expect(zoomAt(cam, 0, 0, 0.0001).zoom).toBe(MIN_ZOOM);
  });

  it('fits bounds centred inside the padding', () => {
    const b = { minX: 100, minY: 100, maxX: 1100, maxY: 600 };
    const c = fitBounds(b, 400, 800, 40);
    expect(c.zoom).toBeCloseTo(0.32);
    const tl = worldToScreen(c, b.minX, b.minY);
    const br = worldToScreen(c, b.maxX, b.maxY);
    expect(tl.x).toBeCloseTo(40);
    expect(br.x).toBeCloseTo(360);
    expect((tl.y + br.y) / 2).toBeCloseTo(400);
  });

  it('does not zoom in past the cap when fitting tiny content', () => {
    const c = fitBounds({ minX: 0, minY: 0, maxX: 10, maxY: 10 }, 400, 800);
    expect(c.zoom).toBe(2);
  });

  it('interpolates cameras from start to end', () => {
    const a: Camera = { x: 0, y: 0, zoom: 1 };
    const b: Camera = { x: 500, y: 300, zoom: 4 };
    expect(lerpCamera(a, b, 0, 400, 800)).toEqual(a);
    const end = lerpCamera(a, b, 1, 400, 800);
    expect(end.x).toBeCloseTo(b.x);
    expect(end.y).toBeCloseTo(b.y);
    expect(end.zoom).toBeCloseTo(b.zoom);
    expect(lerpCamera(a, b, 0.5, 400, 800).zoom).toBeCloseTo(2);
  });
});
