import { describe, expect, it } from 'vitest';
import { boundsOf } from './geometry';
import { clipboardText, cloneElements, copyMarker, stashCopy, stashFor } from './clipboard';
import type { SceneElement, StrokeElement, TableElement } from './types';

const table: TableElement = {
  id: 't',
  type: 'table',
  cx: 100,
  cy: 100,
  w: 200,
  h: 60,
  rotation: 0,
  rows: [[{ text: 'a' }, { text: 'b' }]],
  colWidths: [100, 100],
  header: false,
  fontSize: 15,
  color: 'ink',
};
const ink: StrokeElement = {
  id: 'i',
  type: 'stroke',
  pen: 'fineliner',
  color: 'ink',
  size: 2,
  points: [10, 10, 0.5, 30, 20, 0.5],
  anchor: { table: 't', row: 0, col: 0 },
};

describe('copying things', () => {
  it('gives every copy a new id, moved, and never locked', () => {
    const { copies, ids } = cloneElements([{ ...table, locked: true }], 20, 10);
    expect(copies[0].id).not.toBe('t');
    expect(ids.get('t')).toBe(copies[0].id);
    expect(copies[0].locked).toBeUndefined();
    expect(boundsOf(copies[0]).minX).toBeCloseTo(boundsOf(table).minX + 20);
  });

  it('keeps handwriting with a copied table, and frees it when copied alone', () => {
    const both = cloneElements([table, ink], 0, 0).copies as SceneElement[];
    const anchored = both[1] as StrokeElement;
    expect(anchored.anchor?.table).toBe(both[0].id);
    const alone = cloneElements([ink], 0, 0).copies[0] as StrokeElement;
    expect(alone.anchor).toBeUndefined();
  });

  it('carries the text of text boxes, notes and tables', () => {
    const note: SceneElement = {
      id: 'n',
      type: 'sticky',
      cx: 0,
      cy: 0,
      w: 168,
      h: 168,
      rotation: 0,
      text: 'Buy milk',
      color: '#ffe27a',
    };
    expect(clipboardText([note, table])).toBe('Buy milk\n\na\tb');
    expect(clipboardText([ink])).toBe('');
    expect(copyMarker(3)).toBe('Glassnote: 3 things');
  });

  it('knows its own copy when the same text comes back', () => {
    stashCopy([table], 'a\tb');
    expect(stashFor('a\tb')).toEqual([table]);
    expect(stashFor('a\r\nb')).toBeNull();
    expect(stashFor('something else')).toBeNull();
  });
});
