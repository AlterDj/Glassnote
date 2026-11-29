import { describe, expect, it } from 'vitest';
import { findMatches, fold, occurrences } from './find';
import { LINE_HEIGHT, type Measure } from './text';
import { rangeQuads } from './textRanges';
import type { FrameElement, TableElement, TextElement } from './types';

/** Every character is half a font size wide. */
const measure: Measure = (text, fontSize) => text.length * fontSize * 0.5;

const box = (id: string, text: string, cx: number, cy: number, more: Partial<TextElement> = {}): TextElement => {
  const lines = text.split('\n');
  const w = Math.max(...lines.map((l) => l.length)) * 10;
  return {
    id,
    type: 'text',
    text,
    color: '#222',
    fontSize: 20,
    cx,
    cy,
    w,
    h: lines.length * 20 * LINE_HEIGHT,
    rotation: 0,
    ...more,
  };
};

describe('matching', () => {
  it('ignores case and accents, and maps back to the original text', () => {
    expect(fold('Café').folded).toBe('cafe');
    expect(occurrences('Ein Café, ein cafe, ein CAFÉ', 'café')).toEqual([
      [4, 8],
      [14, 18],
      [24, 28],
    ]);
    expect(occurrences('nothing here', '  ')).toEqual([]);
  });
});

describe('where matches are', () => {
  it('a word on the second line of a box, measured from its left', () => {
    const el = box('t', 'one\ntwo plan', 100, 100);
    const [q] = rangeQuads(el, 8, 12, measure);
    const lh = 20 * LINE_HEIGHT;
    const left = 100 - el.w / 2;
    const top = 100 - el.h / 2;
    expect(q).toEqual([left + 40, top + lh, left + 80, top + lh, left + 80, top + lh * 2, left + 40, top + lh * 2]);
  });

  it('a match across a wrap covers both lines', () => {
    const el = box('t', 'aaa bbb', 100, 100, { width: 40 });
    expect(rangeQuads(el, 2, 6, measure)).toHaveLength(2);
  });
});

describe('finding in a note', () => {
  it('finds in boxes, table cells and frame names, in reading order', () => {
    const table: TableElement = {
      id: 'tb',
      type: 'table',
      cx: 300,
      cy: 400,
      w: 200,
      h: 60,
      rotation: 0,
      color: '#222',
      fontSize: 20,
      colWidths: [100, 100],
      rows: [[{ text: 'Plan B' }, { text: '' }]],
    } as TableElement;
    const frame: FrameElement = {
      id: 'f',
      type: 'frame',
      name: 'The plan',
      cx: 300,
      cy: 350,
      w: 600,
      h: 400,
      rotation: 0,
    };
    const found = findMatches(
      [frame, box('low', 'plan', 50, 500), box('right', 'plan', 400, 100), box('left', 'PLAN', 100, 100), table],
      'plan',
      measure,
      1,
    );
    expect(found.map((m) => m.id)).toEqual(['left', 'right', 'f', 'tb', 'low']);
    expect(found.find((m) => m.id === 'tb')?.cell).toEqual([0, 0]);
  });
});
