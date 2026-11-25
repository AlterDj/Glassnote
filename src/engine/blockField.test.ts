// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { blockOf, decorateField, fieldMarkup, markdownBlock, paragraphs, readField, setBlock } from './blockField';
import { blocksText, markdownText, type Block } from './blocks';
import { readMarkup, type TextMark } from './richText';

const field = (html: string) => {
  const div = document.createElement('div');
  div.innerHTML = html;
  return div;
};

describe('the typing field', () => {
  it('reads back what it was given: text, styles and blocks', () => {
    const text = 'Shopping\nmilk\neggs\nquoted\n\nlast';
    const marks: TextMark[] = [{ start: 0, end: 8, b: true }];
    const blocks: (Block | null)[] = [
      null,
      { kind: 'todo', done: true },
      { kind: 'todo', level: 1 },
      { kind: 'quote' },
      null,
      { kind: 'callout', icon: '⚠️', tone: 'red' },
    ];
    const root = field(fieldMarkup(text, marks, blocks));
    expect(root.children).toHaveLength(6);
    expect(readField(root)).toEqual({ text, marks, blocks });
  });

  it('plain text reads back with no blocks', () => {
    const root = field(fieldMarkup('one\ntwo', undefined, undefined));
    expect(readField(root)).toEqual({ text: 'one\ntwo', marks: undefined, blocks: undefined });
  });

  it('gathers anything loose at the top into a paragraph', () => {
    const root = field('loose text<div>kept</div>');
    expect(paragraphs(root).map((d) => d.textContent)).toEqual(['loose text', 'kept']);
    expect(readField(root).text).toBe('loose text\nkept');
  });

  it('numbers its list items and marks callout runs, as the canvas does', () => {
    const root = field(
      fieldMarkup('a\nb\nc\nd\ne', undefined, [
        { kind: 'number' },
        { kind: 'number' },
        { kind: 'callout' },
        { kind: 'callout' },
        { kind: 'bullet', level: 1 },
      ]),
    );
    decorateField(root, 20, { dark: false, ink: '#222' });
    const divs = paragraphs(root);
    expect(divs.map((d) => d.dataset.m ?? null)).toEqual(['1.', '2.', null, null, '◦']);
    expect(divs[2].dataset.first).toBe('');
    expect(divs[3].dataset.last).toBe('');
    expect(divs[3].dataset.first).toBeUndefined();
    expect(divs[0].style.paddingLeft).toBe('32px');
    expect(divs[4].style.paddingLeft).toBe('64px');
  });

  it('setBlock and blockOf agree', () => {
    const div = document.createElement('div');
    setBlock(div, { kind: 'todo', level: 2, done: true });
    expect(blockOf(div)).toEqual({ kind: 'todo', level: 2, done: true });
    setBlock(div, null);
    expect(blockOf(div)).toBeNull();
  });

  it('knows the Markdown prefixes', () => {
    expect(markdownBlock('-')).toEqual({ kind: 'bullet' });
    expect(markdownBlock('12.')).toEqual({ kind: 'number' });
    expect(markdownBlock('[]')).toEqual({ kind: 'todo' });
    expect(markdownBlock('[x]')).toEqual({ kind: 'todo', done: true });
    expect(markdownBlock('>')).toEqual({ kind: 'quote' });
    expect(markdownBlock('a')).toBeNull();
  });
});

describe('pasted HTML keeps its structure', () => {
  const read = (html: string) => readMarkup(field(html));

  it('lists, nested lists and numbers', () => {
    const r = read('<ul><li>one</li><li>two<ul><li>inner</li></ul></li></ul><ol><li>first</li></ol>');
    expect(r.text).toBe('one\ntwo\ninner\nfirst');
    expect(r.blocks).toEqual([
      { kind: 'bullet' },
      { kind: 'bullet' },
      { kind: 'bullet', level: 1 },
      { kind: 'number' },
    ]);
  });

  it('to-dos from checkboxes, Docs and box characters', () => {
    expect(
      read('<ul><li><input type="checkbox" checked>done</li><li><input type="checkbox">open</li></ul>').blocks,
    ).toEqual([{ kind: 'todo', done: true }, { kind: 'todo' }]);
    expect(read('<ul><li role="checkbox" aria-checked="true">x</li></ul>').blocks).toEqual([
      { kind: 'todo', done: true },
    ]);
    const boxes = read('<p>☐ buy milk</p><p>☑ call</p>');
    expect(boxes.text).toBe('buy milk\ncall');
    expect(boxes.blocks).toEqual([{ kind: 'todo' }, { kind: 'todo', done: true }]);
  });

  it('quotes and callouts', () => {
    const r = read('<blockquote><p>said</p><p>this</p></blockquote><p>after</p><aside>note</aside>');
    expect(r.text).toBe('said\nthis\nafter\nnote');
    expect(r.blocks).toEqual([{ kind: 'quote' }, { kind: 'quote' }, null, { kind: 'callout' }]);
  });

  it('styles inside list items survive', () => {
    const r = read('<ul><li><b>bold</b> item</li></ul>');
    expect(r.marks).toEqual([{ start: 0, end: 4, b: true }]);
  });
});

describe('Markdown in and out', () => {
  it('reads list prefixes into blocks', () => {
    const r = markdownText('Plan\n- one\n  - inner\n1. first\n- [ ] open\n- [x] done\n> quoted');
    expect(r.text).toBe('Plan\none\ninner\nfirst\nopen\ndone\nquoted');
    expect(r.blocks).toEqual([
      null,
      { kind: 'bullet' },
      { kind: 'bullet', level: 1 },
      { kind: 'number' },
      { kind: 'todo' },
      { kind: 'todo', done: true },
      { kind: 'quote' },
    ]);
  });

  it('plain text has no blocks', () => {
    expect(markdownText('just words\nand more')).toEqual({ text: 'just words\nand more', blocks: undefined });
  });

  it('writes blocks back out, and round-trips', () => {
    const text = 'Plan\none\ninner\nfirst\nsecond\nopen\ndone\nquoted';
    const blocks: (Block | null)[] = [
      null,
      { kind: 'bullet' },
      { kind: 'bullet', level: 1 },
      { kind: 'number' },
      { kind: 'number' },
      { kind: 'todo' },
      { kind: 'todo', done: true },
      { kind: 'quote' },
    ];
    const md = blocksText(text, blocks);
    expect(md).toBe('Plan\n- one\n  - inner\n1. first\n2. second\n- [ ] open\n- [x] done\n> quoted');
    expect(markdownText(md)).toEqual({ text, blocks });
  });

  it('a callout goes out with its icon once', () => {
    expect(
      blocksText('a\nb', [
        { kind: 'callout', icon: '⚠️' },
        { kind: 'callout', icon: '⚠️' },
      ]),
    ).toBe('> ⚠️ a\n> b');
  });
});

describe('whole-text block formats', () => {
  it('make every paragraph one kind, keeping levels and ticks, or plain', async () => {
    const { blocksFor, commonBlock, recolourCallouts } = await import('./blocks');
    const text = 'a\nb\nc';
    const was: (Block | null)[] = [{ kind: 'bullet', level: 1 }, null, { kind: 'todo', done: true }];
    expect(blocksFor(text, was, 'todo')).toEqual([
      { kind: 'todo', level: 1 },
      { kind: 'todo' },
      { kind: 'todo', done: true },
    ]);
    expect(blocksFor(text, was, 'quote')).toEqual([{ kind: 'quote' }, { kind: 'quote' }, { kind: 'quote' }]);
    expect(blocksFor(text, was, 'plain')).toBeUndefined();
    const callouts = blocksFor('x\ny', undefined, 'callout');
    expect(recolourCallouts('x\ny', callouts, { tone: 'green', icon: '📌' })).toEqual([
      { kind: 'callout', icon: '📌', tone: 'green' },
      { kind: 'callout', icon: '📌', tone: 'green' },
    ]);
    expect(commonBlock([{ text, blocks: was }]).kind).toBeUndefined();
    expect(commonBlock([{ text: 'p\nq', blocks: undefined }]).kind).toBeNull();
    expect(commonBlock([{ text: 'x\ny', blocks: callouts }])).toEqual({ kind: 'callout', icon: '💡', tone: 'yellow' });
  });
});
