import { describe, expect, it } from 'vitest';
import { dashPattern, headsData, headsOf, outlineData, roundedPolygon, withAlpha } from './shapeGeometry';

describe('shape outlines', () => {
  it('draws a sharp box corner to corner, and a rounded one with curves', () => {
    expect(outlineData({ kind: 'rect', w: 100, h: 50 })).toBe('M-50 -25L50 -25L50 25L-50 25Z');
    const round = outlineData({ kind: 'rect', w: 100, h: 50, round: true });
    expect(round.match(/Q/g)).toHaveLength(4);
  });

  it('draws a diamond through the middles of the sides', () => {
    expect(outlineData({ kind: 'diamond', w: 80, h: 40 })).toBe('M0 -20L40 0L0 20L-40 0Z');
  });

  it('never rounds past the middle of a short side', () => {
    const d = roundedPolygon(
      [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      100,
    );
    expect(d.startsWith('M')).toBe(true);
    expect(d).not.toContain('NaN');
  });
});

describe('line ends', () => {
  it('puts an arrowhead on an arrow and nothing on a line, unless told otherwise', () => {
    expect(headsOf({ kind: 'arrow' })).toEqual(['none', 'arrow']);
    expect(headsOf({ kind: 'line' })).toEqual(['none', 'none']);
    expect(headsOf({ kind: 'line', startHead: 'dot', endHead: 'triangle' })).toEqual(['dot', 'triangle']);
  });

  it('fills triangles and dots, and outlines arrows and bars', () => {
    const heads = headsData({ kind: 'line', w: 200, size: 2, startHead: 'dot', endHead: 'triangle' });
    expect(heads).toHaveLength(2);
    expect(heads.every((h) => h.fill)).toBe(true);
    const open = headsData({ kind: 'arrow', w: 200, size: 2, startHead: 'bar' });
    expect(open.map((h) => h.fill)).toEqual([false, false]);
  });
});

describe('dashes and tints', () => {
  it('scales dashes with the line', () => {
    expect(dashPattern('dashed', 2)).toEqual([8, 5.2]);
    expect(dashPattern('solid', 2)).toEqual([]);
    expect(dashPattern('dotted', 3)[1]).toBeCloseTo(6.6);
  });

  it('turns a colour see-through', () => {
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255, 0, 0, 0.5)');
    expect(withAlpha('ink', 0.5)).toBe('ink');
  });
});
