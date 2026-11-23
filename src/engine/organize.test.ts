import { describe, expect, it } from 'vitest';
import { alignMoves, distributeMoves, tidyMoves } from './arrange';
import { cloneElements } from './clipboard';
import { flipElement } from './elements';
import { expandToGroups, inGroup, outOfGroup, unitsOf } from './groups';
import { snapBox, snapPoint, snapTargets } from './snap';
import type { Bounds, ShapeElement, StrokeElement } from './types';

const box = (minX: number, minY: number, w: number, h: number): Bounds => ({
  minX,
  minY,
  maxX: minX + w,
  maxY: minY + h,
});
const rect = (id: string, groupIds?: string[]): ShapeElement => ({
  id,
  type: 'shape',
  kind: 'rect',
  cx: 0,
  cy: 0,
  w: 10,
  h: 10,
  rotation: 0,
  color: 'ink',
  size: 2,
  groupIds,
});

describe('groups', () => {
  const els = [rect('a', ['g']), rect('b', ['g']), rect('c'), rect('d', ['inner', 'outer']), rect('e', ['outer'])];

  it('picking one brings its whole outermost group', () => {
    expect(expandToGroups(['a'], els)).toEqual(['a', 'b']);
    expect(expandToGroups(['d'], els)).toEqual(['d', 'e']);
    expect(expandToGroups(['c'], els)).toEqual(['c']);
  });

  it('inside a group stepped into, things are picked one at a time', () => {
    expect(expandToGroups(['a'], els, 'g')).toEqual(['a']);
  });

  it('arranges a group as one unit', () => {
    expect(unitsOf(els).map((u) => u.map((e) => e.id))).toEqual([['a', 'b'], ['c'], ['d', 'e']]);
  });

  it('groups and ungroups one level at a time', () => {
    const g = inGroup(rect('x', ['inner']), 'outer');
    expect(g.groupIds).toEqual(['inner', 'outer']);
    expect(outOfGroup(g).groupIds).toEqual(['inner']);
    expect(outOfGroup(outOfGroup(g)).groupIds).toBeUndefined();
  });

  it('copies stay grouped, in a group of their own', () => {
    const { copies } = cloneElements([rect('a', ['g']), rect('b', ['g'])], 0, 0);
    expect(copies[0].groupIds).toEqual(copies[1].groupIds);
    expect(copies[0].groupIds).not.toEqual(['g']);
  });
});

describe('lining up and spacing out', () => {
  const boxes = [box(0, 0, 10, 10), box(30, 20, 20, 10), box(100, 5, 10, 30)];

  it('aligns left edges, right edges and middles', () => {
    expect(alignMoves(boxes, 'left').map((m) => m.dx)).toEqual([0, -30, -100]);
    expect(alignMoves(boxes, 'right').map((m) => m.dx)).toEqual([100, 60, 0]);
    expect(alignMoves(boxes, 'centerY').map((m) => m.dy)).toEqual([12.5, -7.5, -2.5]);
  });

  it('aligns within a page when given one', () => {
    expect(alignMoves([box(10, 10, 20, 20)], 'centerX', box(0, 0, 100, 100))[0].dx).toBe(30);
  });

  it('spaces things out evenly, the first and last staying', () => {
    const m = distributeMoves(boxes, 'x');
    expect(m[0].dx).toBe(0);
    expect(m[2].dx).toBe(0);
    // Gaps: (110 - 40) / 2 = 35 each, so the middle one starts at 45.
    expect(30 + m[1].dx).toBe(45);
  });

  it('tidies into an even grid in reading order', () => {
    const notes = [box(0, 0, 10, 10), box(50, 3, 10, 10), box(7, 40, 10, 10), box(90, 44, 10, 10)];
    const m = tidyMoves(notes, 5);
    const placed = notes.map((b, i) => [b.minX + m[i].dx, b.minY + m[i].dy]);
    expect(placed).toEqual([
      [0, 0],
      [15, 0],
      [0, 15],
      [15, 15],
    ]);
  });
});

describe('snapping', () => {
  const targets = snapTargets([box(100, 100, 50, 50)]);

  it('pulls a near edge onto another thing’s edge, with a guide', () => {
    const s = snapBox(box(153, 0, 20, 20), targets, 5);
    expect(s.dx).toBe(-3);
    expect(s.guides[0]).toMatchObject({ axis: 'x', at: 150 });
  });

  it('leaves things alone when nothing is near', () => {
    expect(snapBox(box(300, 300, 10, 10), targets, 5)).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it('snaps a dragged handle only along the sides it moves', () => {
    const p = snapPoint(124, 98, targets, 5, { x: false, y: true });
    expect([p.x, p.y]).toEqual([124, 100]);
  });
});

describe('flipping', () => {
  it('mirrors ink about a line', () => {
    const s: StrokeElement = {
      id: 's',
      type: 'stroke',
      pen: 'fineliner',
      color: 'ink',
      size: 2,
      points: [0, 0, 0.5, 10, 5, 0.5],
    };
    expect((flipElement(s, 'x', 5, 0) as StrokeElement).points).toEqual([10, 0, 0.5, 0, 5, 0.5]);
  });

  it('turns a line the other way, and a triangle’s top corner to the other side', () => {
    const line: ShapeElement = { ...rect('l'), kind: 'line', rotation: 0.3 };
    expect((flipElement(line, 'x', 0, 0) as ShapeElement).rotation).toBeCloseTo(Math.PI - 0.3);
    const tri: ShapeElement = { ...rect('t'), kind: 'triangle', apex: 0.2 };
    expect((flipElement(tri, 'x', 0, 0) as ShapeElement).apex).toBeCloseTo(0.8);
  });
});
