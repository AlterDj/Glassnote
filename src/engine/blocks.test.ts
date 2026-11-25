import { describe, expect, it } from 'vitest';
import { BLOCK_EM, layoutBlocks, normalizeBlocks, stackLines, tidyBlock, type Block } from './blocks';
import { layoutRich } from './richText';
import { LINE_HEIGHT } from './textWrap';

/** Every character half the font size wide: easy to reason about. */
const measure = (text: string, size: number) => text.length * size * 0.5;
const base = { font: 'sans', weight: 450 } as const;
const SIZE = 20;
const LH = SIZE * LINE_HEIGHT;

const lay = (text: string, blocks: (Block | null)[] | undefined, maxWidth?: number) =>
  layoutBlocks(text, undefined, blocks, SIZE, measure, base, maxWidth);

describe('layoutBlocks', () => {
  it('without blocks is exactly the plain layout', () => {
    const text = 'first line\nsecond, which is longer and wraps';
    const plain = stackLines(layoutRich(text, undefined, SIZE, measure, base, 200), SIZE, 200);
    expect(lay(text, undefined, 200)).toEqual(plain);
    expect(lay(text, [null, null], 200)).toEqual(plain);
    expect(plain.lines.map((l) => l.y)).toEqual(plain.lines.map((_, i) => i * LH));
    expect(plain.lines.every((l) => l.x === 0)).toBe(true);
  });

  it('indents list items by level and wraps within what is left', () => {
    const L = lay('one\ntwo two two two', [{ kind: 'bullet' }, { kind: 'bullet', level: 1 }], 120);
    expect(L.lines[0].x).toBeCloseTo(BLOCK_EM.list * SIZE);
    expect(L.lines[1].x).toBeCloseTo(2 * BLOCK_EM.list * SIZE);
    // 120 less the 64 indent leaves 56: "two two" is 70 wide, so each word gets a line.
    expect(L.lines.slice(1).map((l) => l.text)).toEqual(['two', 'two', 'two', 'two']);
    expect(L.markers.map((m) => (m.kind === 'bullet' ? m.glyph : ''))).toEqual(['•', '◦']);
    // A marker sits beside its paragraph's first line only.
    expect(L.markers[1].y).toBeCloseTo(L.lines[1].y + LH / 2);
  });

  it('numbers count per level and start again after other text', () => {
    const blocks: (Block | null)[] = [
      { kind: 'number' },
      { kind: 'number' },
      { kind: 'number', level: 1 },
      { kind: 'number', level: 1 },
      { kind: 'number' },
      null,
      { kind: 'number' },
    ];
    const L = lay('a\nb\nc\nd\ne\nplain\nf', blocks);
    expect(L.markers.map((m) => (m.kind === 'number' ? m.text : ''))).toEqual(['1.', '2.', '1.', '2.', '3.', '1.']);
  });

  it('a bullet at a level restarts the numbers there', () => {
    const L = lay('a\nb\nc', [{ kind: 'number' }, { kind: 'bullet' }, { kind: 'number' }]);
    expect(L.markers.filter((m) => m.kind === 'number').map((m) => (m.kind === 'number' ? m.text : ''))).toEqual([
      '1.',
      '1.',
    ]);
  });

  it('a ticked to-do is struck through and faded', () => {
    const L = lay('buy milk', [{ kind: 'todo', done: true }]);
    expect(L.lines[0].faded).toBe(true);
    expect(L.lines[0].pieces.every((p) => p.flags & 8)).toBe(true);
    expect(L.markers[0]).toMatchObject({ kind: 'todo', done: true, paragraph: 0 });
  });

  it('neighbouring callouts of one tint share a box, padded above and below', () => {
    const pad = BLOCK_EM.calloutPad * SIZE;
    const L = lay('note\nmore\nafter', [{ kind: 'callout' }, { kind: 'callout' }, null], 300);
    expect(L.callouts).toHaveLength(1);
    expect(L.callouts[0]).toMatchObject({ y: 0, w: 300, h: pad * 2 + LH * 2, icon: '💡', tone: 'yellow' });
    expect(L.lines[0].y).toBeCloseTo(pad);
    expect(L.lines[2].y).toBeCloseTo(pad * 2 + LH * 2);
    expect(L.h).toBeCloseTo(pad * 2 + LH * 3);
  });

  it('a change of tint starts a new callout', () => {
    const L = lay('a\nb', [{ kind: 'callout' }, { kind: 'callout', tone: 'blue', icon: '⚠️' }]);
    expect(L.callouts.map((c) => [c.tone, c.icon])).toEqual([
      ['yellow', '💡'],
      ['blue', '⚠️'],
    ]);
  });

  it('a run of quotes has one bar the height of its lines', () => {
    const L = lay('said\nthis\nend', [{ kind: 'quote' }, { kind: 'quote' }, null]);
    expect(L.bars).toHaveLength(1);
    expect(L.bars[0].h).toBeCloseTo(LH * 2);
    expect(L.lines[0].x).toBeCloseTo(BLOCK_EM.quote * SIZE);
    expect(L.lines[2].x).toBe(0);
  });

  it('without a set width, the box fits its widest indented line', () => {
    const L = lay('ab\nabcdef', [null, { kind: 'bullet' }]);
    expect(L.w).toBeCloseTo(BLOCK_EM.list * SIZE + 6 * SIZE * 0.5);
  });
});

describe('normalizeBlocks', () => {
  it('drops trailing plain paragraphs, extras and defaults', () => {
    expect(normalizeBlocks('a\nb\nc', [{ kind: 'bullet', level: 0 }, null, null])).toEqual([{ kind: 'bullet' }]);
    expect(normalizeBlocks('a', [null, { kind: 'quote' }])).toBeUndefined();
    expect(normalizeBlocks('a', [{ kind: 'callout', icon: '💡', tone: 'yellow' }])).toEqual([{ kind: 'callout' }]);
    expect(normalizeBlocks('a', undefined)).toBeUndefined();
  });

  it('keeps only what applies to each kind', () => {
    expect(tidyBlock({ kind: 'quote', level: 2, done: true })).toEqual({ kind: 'quote' });
    expect(tidyBlock({ kind: 'todo', level: 9, done: true })).toEqual({ kind: 'todo', level: 3, done: true });
  });
});
