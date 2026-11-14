import { describe, expect, it } from 'vitest';
import { DEFAULT_PAPER, defaultPaper } from './pens';

describe('new note paper', () => {
  it('is the light paper where the system theme is unknown', () => {
    expect(defaultPaper()).toEqual(DEFAULT_PAPER);
  });
});
