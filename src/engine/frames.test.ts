import { describe, expect, it } from 'vitest';
import { frameOf, hitFrame, labelRect, membersOf, nextFrameName } from './frames';
import type { FrameElement, SceneElement, StrokeElement } from './types';

const frame = (id: string, cx: number, cy: number, w: number, h: number, name = id): FrameElement => ({
  id,
  type: 'frame',
  cx,
  cy,
  w,
  h,
  rotation: 0,
  name,
});
const note = (id: string, cx: number, cy: number): SceneElement => ({
  id,
  type: 'sticky',
  cx,
  cy,
  w: 40,
  h: 40,
  rotation: 0,
  text: '',
  color: '#ffe27a',
});

describe('frames', () => {
  const big = frame('big', 100, 100, 200, 200);
  const small = frame('small', 150, 150, 60, 60);

  it('hold what has its middle inside, the topmost frame winning', () => {
    expect(frameOf(note('a', 20, 20), [big, small])?.id).toBe('big');
    expect(frameOf(note('b', 150, 150), [big, small])?.id).toBe('small');
    expect(frameOf(note('c', 500, 500), [big, small])).toBeNull();
    expect(frameOf(small, [big, small])).toBeNull();
  });

  it('judge ink by the middle of its line', () => {
    const ink: StrokeElement = {
      id: 's',
      type: 'stroke',
      pen: 'fineliner',
      color: 'ink',
      size: 2,
      points: [10, 10, 0.5, 30, 30, 0.5],
    };
    expect(membersOf(big, [big, ink, note('far', 900, 900)]).map((e) => e.id)).toEqual(['s']);
  });

  it('are picked by their edge or their name, not their inside', () => {
    expect(hitFrame(big, 0, 100, 4, 1)).toBe(true);
    expect(hitFrame(big, 100, 100, 4, 1)).toBe(false);
    const l = labelRect(big, 1);
    expect(hitFrame(big, l.minX + 2, (l.minY + l.maxY) / 2, 4, 1)).toBe(true);
  });

  it('are named in turn', () => {
    expect(nextFrameName([])).toBe('Frame 1');
    expect(nextFrameName([frame('x', 0, 0, 1, 1, 'Frame 2')])).toBe('Frame 3');
  });
});
