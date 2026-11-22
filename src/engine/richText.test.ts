// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { allHave, flagsOf, layoutRich, markupOf, marksFromFlags, normalizeMarks, readMarkup, setAll } from './richText';
import type { Measure } from './text';

// Every character is half the font size wide; bold ones a little wider.
const measure: Measure = (text, size, style) => text.length * size * (style && style.weight >= 700 ? 0.6 : 0.5);
const base = { font: 'sans' as const, weight: 450 };

describe('marks', () => {
  it('merge into the fewest stretches, and vanish when empty', () => {
    expect(
      normalizeMarks(10, [
        { start: 0, end: 3, b: true },
        { start: 3, end: 5, b: true },
      ]),
    ).toEqual([{ start: 0, end: 5, b: true }]);
    expect(normalizeMarks(4, [{ start: 2, end: 9, i: true }])).toEqual([{ start: 2, end: 4, i: true }]);
    expect(normalizeMarks(4, [])).toBeUndefined();
    expect(
      marksFromFlags(
        flagsOf(6, [
          { start: 0, end: 4, b: true },
          { start: 2, end: 6, u: true },
        ]),
      ),
    ).toEqual([
      { start: 0, end: 2, b: true },
      { start: 2, end: 4, b: true, u: true },
      { start: 4, end: 6, u: true },
    ]);
  });

  it('go on and off the whole text', () => {
    const on = setAll('hello', [{ start: 0, end: 2, b: true }], 'b', true);
    expect(allHave('hello', on, 'b')).toBe(true);
    expect(setAll('hello', on, 'b', false)).toBeUndefined();
  });
});

describe('laying out styled text', () => {
  it('lays plain text out exactly as before', () => {
    const lines = layoutRich('one two three', undefined, 10, measure, base, 40);
    expect(lines.map((l) => l.text)).toEqual(['one two', 'three']);
  });

  it('splits a line into pieces where the style changes', () => {
    const [line] = layoutRich('a bold word', [{ start: 2, end: 6, b: true }], 10, measure, base);
    expect(line.pieces.map((p) => p.text)).toEqual(['a ', 'bold', ' word']);
    expect(line.pieces[1].x).toBeCloseTo(10);
    expect(line.pieces[1].w).toBeCloseTo(24);
    expect(line.w).toBeCloseTo(10 + 24 + 25);
  });

  it('wraps across style changes, keeping each word whole', () => {
    const lines = layoutRich('aa bbbb cc', [{ start: 3, end: 7, i: true }], 10, measure, base, 30);
    expect(lines.map((l) => l.text)).toEqual(['aa', 'bbbb', 'cc']);
    expect(lines[1].pieces[0].flags).toBe(2);
  });
});

describe('the editing field’s markup', () => {
  const read = (html: string) => {
    const div = document.createElement('div');
    div.innerHTML = html;
    return readMarkup(div);
  };

  it('comes back as the same text and styles', () => {
    const text = 'Hi bold\nand under';
    const marks = [
      { start: 3, end: 7, b: true as const },
      { start: 12, end: 17, u: true as const },
    ];
    expect(read(markupOf(text, marks))).toEqual({ text, marks });
    expect(read(markupOf('end\n', undefined)).text).toBe('end\n');
  });

  it('reads tags and inline styles from pasted HTML, the inline style winning', () => {
    const docs = read(
      '<b style="font-weight:normal"><span>plain </span><span style="font-weight:700">heavy</span></b>',
    );
    expect(docs.text).toBe('plain heavy');
    expect(docs.marks).toEqual([{ start: 6, end: 11, b: true }]);
    const blocks = read('<p>one <em>two</em></p><p><s>three</s></p>');
    expect(blocks.text).toBe('one two\nthree');
    expect(blocks.marks).toEqual([
      { start: 4, end: 7, i: true },
      { start: 8, end: 13, s: true },
    ]);
  });
});
