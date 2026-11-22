import { describe, expect, it } from 'vitest';
import { Arbiter, type GestureDelta } from '../input/arbiter';
import { layoutPages, PAGE_GAP } from '../pages';
import { thumbnailCamera } from '../render/thumbnail';
import {
  normaliseAngle,
  RULER_HALF,
  rulerDegrees,
  rulerOffset,
  rulerSide,
  rulerZone,
  settleAngle,
  snapToEdge,
  turnRuler,
  type Ruler,
} from './ruler';

const flat: Ruler = { x: 200, y: 300, angle: 0 };
const upright: Ruler = { x: 200, y: 300, angle: Math.PI / 2 };

describe('ruler', () => {
  it('tells a grip on the ruler from a stroke along its edge', () => {
    expect(rulerZone(flat, 50, 300)).toBe('body');
    expect(rulerZone(flat, 900, 300 + RULER_HALF - 12)).toBe('body');
    // Just inside the edge and a little outside it both mean "draw along the edge".
    expect(rulerZone(flat, 50, 300 + RULER_HALF - 4)).toBe('edge');
    expect(rulerZone(flat, 50, 300 - RULER_HALF - 20)).toBe('edge');
    expect(rulerZone(flat, 50, 300 + RULER_HALF + 60)).toBeNull();
  });

  it('measures across the ruler whichever way it is turned', () => {
    expect(rulerOffset(flat, 999, 320)).toBeCloseTo(20);
    expect(rulerOffset(upright, 180, 999)).toBeCloseTo(20);
    expect(rulerSide(flat, 0, 250)).toBe(-1);
    expect(rulerSide(flat, 0, 350)).toBe(1);
  });

  it('puts every point of a stroke on the chosen edge', () => {
    expect(snapToEdge(flat, 1, 123, 351)).toEqual({ x: 123, y: 300 + RULER_HALF });
    expect(snapToEdge(flat, -1, 123, 240).y).toBe(300 - RULER_HALF);
    const p = snapToEdge(upright, -1, 260, 77);
    expect(p.x).toBeCloseTo(200 + RULER_HALF);
    expect(p.y).toBeCloseTo(77);
    // Along a slanted ruler the snapped points all lie the same distance from its centre line.
    const slanted: Ruler = { x: 10, y: 20, angle: 0.6 };
    for (const [x, y] of [
      [0, 0],
      [300, 90],
      [-80, 400],
    ]) {
      const s = snapToEdge(slanted, 1, x, y);
      expect(rulerOffset(slanted, s.x, s.y)).toBeCloseTo(RULER_HALF);
    }
  });

  it('turns about the fingers, not about its own centre', () => {
    const turned = turnRuler(flat, 300, 300, Math.PI / 2);
    expect(turned.angle).toBeCloseTo(Math.PI / 2);
    expect(turned.x).toBeCloseTo(300);
    expect(turned.y).toBeCloseTo(200);
    // The pivot is still on the centre line afterwards.
    expect(rulerOffset(turned, 300, 300)).toBeCloseTo(0);
  });

  it('keeps the angle within half a turn and settles near 45° steps', () => {
    expect(normaliseAngle(-0.1)).toBeCloseTo(Math.PI - 0.1);
    expect(normaliseAngle(Math.PI + 0.2)).toBeCloseTo(0.2);
    expect(settleAngle((44 * Math.PI) / 180)).toBeCloseTo(Math.PI / 4);
    expect(settleAngle((30 * Math.PI) / 180)).toBeCloseTo((30 * Math.PI) / 180);
    expect(settleAngle((179 * Math.PI) / 180)).toBeCloseTo(0);
    expect(rulerDegrees(Math.PI / 2)).toBe(90);
    expect(rulerDegrees(Math.PI - 0.001)).toBe(0);
  });
});

describe('two-finger twist', () => {
  it('reports how far the fingers have turned', () => {
    const changes: GestureDelta[] = [];
    const arbiter = new Arbiter({
      strokeStart: () => undefined,
      strokeMove: () => undefined,
      strokeEnd: () => undefined,
      strokeCancel: () => undefined,
      gestureStart: () => undefined,
      gestureChange: (g) => changes.push(g),
      gestureEnd: () => undefined,
      tap: () => undefined,
    });
    arbiter.down({ id: 1, x: 100, y: 200, t: 0, kind: 'touch', contact: 20 });
    arbiter.down({ id: 2, x: 200, y: 200, t: 10, kind: 'touch', contact: 20 });
    // Swing the second finger a quarter turn around the first, in steps.
    let t = 20;
    for (const deg of [20, 45, 70, 90]) {
      const a = (deg * Math.PI) / 180;
      arbiter.move({ id: 2, x: 100 + 100 * Math.cos(a), y: 200 + 100 * Math.sin(a), t: (t += 10) });
    }
    const total = changes.reduce((sum, g) => sum + g.rotation, 0);
    // The first move only starts the gesture, so the turn is counted from 20°.
    expect(total).toBeCloseTo((70 * Math.PI) / 180);
  });
});

describe('document pages', () => {
  const pages = [
    { assetId: 'a', width: 760, height: 1000 },
    { assetId: 'b', width: 760, height: 500 },
  ];

  it('stacks pages in a column, locked, with a gap between them', () => {
    const [first, second] = layoutPages(pages, 400, 50);
    expect(first).toMatchObject({ type: 'image', assetId: 'a', cx: 400, cy: 550, locked: true });
    expect(second.cy - second.h / 2).toBe(50 + 1000 + PAGE_GAP);
    expect(first.id).not.toBe(second.id);
  });

  it('shows the top of a long document in a thumbnail, at full width', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ assetId: `p${i}`, width: 760, height: 1000 }));
    const cam = thumbnailCamera(layoutPages(many, 380, 0), 360, 450);
    // The page fills the card's width, and the view starts at the top of the first page.
    expect(760 * cam.zoom).toBeGreaterThan(280);
    expect(cam.y).toBeLessThan(0);
    expect(cam.y * cam.zoom).toBeGreaterThan(-60);
  });
});
