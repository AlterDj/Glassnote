// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { fieldRange, inQuad, replaceRange } from './spelling';

describe('putting a correction in', () => {
  it('replaces the words and keeps the styles round them', () => {
    expect(replaceRange('teh cat', undefined, 0, 3, 'the')).toEqual({ text: 'the cat', marks: undefined });
    // "big" bold: the longer word that replaces it is bold too, and what follows moves along.
    const fixed = replaceRange('a bgi dog', [{ start: 2, end: 5, b: true }], 2, 5, 'bigger');
    expect(fixed.text).toBe('a bigger dog');
    expect(fixed.marks).toEqual([{ start: 2, end: 8, b: true }]);
  });
});

describe('where things are', () => {
  it('a point in a turned rectangle', () => {
    const q = [0, 0, 10, 10, 0, 20, -10, 10];
    expect(inQuad(q, 0, 10)).toBe(true);
    expect(inQuad(q, 9, 2)).toBe(false);
  });

  it('a stretch of text in the typing field, across styled words and paragraphs', () => {
    const field = document.createElement('div');
    field.innerHTML = '<div>one <b>two</b></div><div>three</div>';
    const r = fieldRange(field, 4, 13)!;
    expect(r.toString()).toBe('twothree');
    expect(fieldRange(field, 8, 13)!.toString()).toBe('three');
  });
});
