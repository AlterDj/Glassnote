// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { parseClipboardTable } from '@/features/import/table';
import { htmlText, isEmpty } from './paste';

describe('pasting', () => {
  it('keeps the lines of copied rich text', () => {
    expect(htmlText('<p>Buy milk</p><p>Call <b>Ana</b><br>at six</p>')).toBe('Buy milk\nCall Ana\nat six');
  });

  it('tells plain text from a table', () => {
    expect(parseClipboardTable(undefined, 'just a sentence')).toBeNull();
    expect(parseClipboardTable(undefined, 'a\tb\n1\t2')?.rows.length).toBe(2);
  });

  it('knows when nothing was copied', () => {
    expect(isEmpty({ image: null, text: '  ' })).toBe(true);
    expect(isEmpty({ image: null, text: 'hi' })).toBe(false);
  });
});
