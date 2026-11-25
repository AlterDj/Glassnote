import { describe, expect, it } from 'vitest';
import {
  attachAt,
  attachTo,
  followTargets,
  nearestSide,
  releaseStray,
  sideFacing,
  sidePoint,
  ATTACH_GAP,
} from './connectors';
import { boxBetween, endsOf } from './route';
import type { SceneElement, ShapeElement } from './types';

const rect = (id: string, cx: number, cy: number, w = 100, h = 60, rotation = 0): SceneElement => ({
  id,
  type: 'shape',
  kind: 'rect',
  cx,
  cy,
  w,
  h,
  rotation,
  color: '#222222',
  size: 2,
});

const lineBetween = (
  ax: number,
  ay: number,
  bx: number,
  by: number,
  extra: Partial<ShapeElement> = {},
): ShapeElement => ({
  id: 'l',
  type: 'shape',
  kind: 'arrow',
  ...boxBetween(ax, ay, bx, by),
  h: 0,
  color: '#222222',
  size: 2,
  ...extra,
});

const round = (v: number) => Math.round(v * 100) / 100 + 0;

describe('side points', () => {
  it('sit at the middle of each side, a little out, leaving the way the side faces', () => {
    const r = rect('a', 100, 100);
    expect(sidePoint(r, 'right')).toEqual({ x: 150 + ATTACH_GAP, y: 100, exit: 'right' });
    expect(sidePoint(r, 'top')).toEqual({ x: 100, y: 70 - ATTACH_GAP, exit: 'top' });
  });

  it('turn with the thing, leaving along the nearest axis', () => {
    const r = rect('a', 0, 0, 100, 60, Math.PI / 2);
    const p = sidePoint(r, 'right', 0);
    expect([round(p.x), round(p.y)]).toEqual([0, 50]);
    expect(p.exit).toBe('bottom');
  });

  it('a triangle is reached at its tip and halfway down its sides', () => {
    const tri: SceneElement = { ...(rect('t', 0, 0, 100, 80) as ShapeElement), kind: 'triangle' };
    expect(sidePoint(tri, 'top', 0)).toMatchObject({ x: 0, y: -40 });
    expect(sidePoint(tri, 'left', 0)).toMatchObject({ x: -25, y: 0 });
  });

  it('the nearest side to a point', () => {
    const r = rect('a', 0, 0);
    expect(nearestSide(r, 80, 5)).toBe('right');
    expect(nearestSide(r, -3, 40)).toBe('bottom');
  });
});

describe('attaching', () => {
  it('finds the topmost thing near a point, and not lines or locked things', () => {
    const els = [rect('below', 0, 0), rect('above', 20, 0), lineBetween(0, 0, 300, 0)];
    expect(attachAt(els, 30, 0, 10)?.el.id).toBe('above');
    expect(attachAt(els, 500, 500, 10)).toBeNull();
    expect(attachAt([{ ...els[0], locked: true }], 0, 0, 10)).toBeNull();
  });

  it('follows a moved target, and lets go of one that is gone', () => {
    const a = rect('a', 0, 0);
    const b = rect('b', 300, 0);
    const from = sidePoint(a, 'right');
    const to = sidePoint(b, 'left');
    const line = lineBetween(from.x, from.y, to.x, to.y, { start: attachTo(a, 'right'), end: attachTo(b, 'left') });
    const moved = { ...b, cy: 120 } as SceneElement;
    const followed = followTargets(line, (id) => (id === 'a' ? a : moved));
    expect(endsOf(followed).map(round)).toEqual([56, 0, 244, 120]);
    expect(followed.end).toEqual(line.end);
    // Nothing moved: the very same line.
    expect(followTargets(line, (id) => (id === 'a' ? a : b))).toBe(line);
    const gone = followTargets(line, (id) => (id === 'a' ? a : undefined));
    expect(gone.end).toBeUndefined();
    expect(endsOf(gone).map(round)).toEqual(endsOf(line).map(round));
  });

  it('an end that no longer sits on its side point lets go, unless its thing moved too', () => {
    const a = rect('a', 0, 0);
    const b = rect('b', 300, 0);
    const lookup = (id: string) => (id === 'a' ? a : id === 'b' ? b : undefined);
    const from = sidePoint(a, 'right');
    const to = sidePoint(b, 'left');
    const line = lineBetween(from.x, from.y, to.x, to.y, { start: attachTo(a, 'right'), end: attachTo(b, 'left') });
    expect(releaseStray(line, lookup, new Set(['l']))).toBe(line);
    const shifted = { ...line, cy: line.cy + 40 };
    const alone = releaseStray(shifted, lookup, new Set(['l']));
    expect(alone.start).toBeUndefined();
    expect(alone.end).toBeUndefined();
    expect(releaseStray(shifted, lookup, new Set(['l', 'a', 'b']))).toBe(shifted);
  });

  it('the side facing a point, measured against the shape', () => {
    const wide = rect('w', 0, 0, 400, 40);
    expect(sideFacing(wide, 100, 60)).toBe('bottom');
    expect(sideFacing(wide, 300, 10)).toBe('right');
  });
});
