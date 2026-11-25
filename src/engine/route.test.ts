import { describe, expect, it } from 'vitest';
import { boxBetween, elbowRoute, endsOf, routePoints, sideOf } from './route';
import type { Side } from './types';

/** Every segment runs straight across or straight down. */
const rightAngled = (pts: number[]) => {
  for (let i = 2; i < pts.length; i += 2) {
    const flat = Math.abs(pts[i + 1] - pts[i - 1]) < 1e-6;
    const upright = Math.abs(pts[i] - pts[i - 2]) < 1e-6;
    if (!flat && !upright) return false;
  }
  return true;
};

/** The first segment leaves the start along its exit, and the last comes into the end against its exit. */
const leavesRight = (pts: number[], e0: Side, e1: Side) => {
  const dir = (x0: number, y0: number, x1: number, y1: number) => sideOf(x1 - x0, y1 - y0);
  const n = pts.length;
  return dir(pts[0], pts[1], pts[2], pts[3]) === e0 && dir(pts[n - 2], pts[n - 1], pts[n - 4], pts[n - 3]) === e1;
};

describe('elbow routes', () => {
  const cases: [string, number, number, Side, number, number, Side][] = [
    ['facing each other across', 0, 0, 'right', 200, 80, 'left'],
    ['facing each other down', 0, 0, 'bottom', 120, 200, 'top'],
    ['an L, across then down', 0, 0, 'right', 200, 150, 'top'],
    ['an L, down then across', 0, 0, 'bottom', 200, 150, 'left'],
    ['both leaving the same way', 0, 0, 'right', 100, 120, 'right'],
    ['facing away from each other', 0, 0, 'left', 200, 50, 'right'],
    ['an L that would turn back', 0, 0, 'right', -100, 150, 'top'],
  ];
  it.each(cases)('%s: only right angles, leaving each end the right way', (_, ax, ay, e0, bx, by, e1) => {
    const pts = elbowRoute(ax, ay, e0, bx, by, e1);
    expect(pts.slice(0, 2)).toEqual([ax, ay]);
    expect(pts.slice(-2)).toEqual([bx, by]);
    expect(rightAngled(pts)).toBe(true);
    expect(leavesRight(pts, e0, e1)).toBe(true);
  });

  it('two ends in line facing each other make a straight run', () => {
    expect(elbowRoute(0, 0, 'right', 200, 0, 'left')).toEqual([0, 0, 200, 0]);
  });

  it('an L where it can, a Z through the middle where it must', () => {
    expect(elbowRoute(0, 0, 'right', 200, 150, 'top')).toEqual([0, 0, 200, 0, 200, 150]);
    expect(elbowRoute(0, 0, 'right', 200, 80, 'left')).toEqual([0, 0, 100, 0, 100, 80, 200, 80]);
  });
});

describe('a line as stored', () => {
  it('its ends and its box agree', () => {
    const box = { ...boxBetween(10, 20, 110, 70), h: 0 };
    const [ax, ay, bx, by] = endsOf(box);
    expect([ax, ay, bx, by].map((v) => Math.round(v))).toEqual([10, 20, 110, 70]);
  });

  it('straight lines are their two ends; elbows bend', () => {
    const box = { ...boxBetween(0, 0, 200, 100), h: 0 };
    expect(routePoints(box).length).toBe(4);
    const elbow = routePoints({ ...box, route: 'elbow' });
    expect(elbow.length).toBeGreaterThan(4);
    expect(rightAngled(elbow)).toBe(true);
  });
});
