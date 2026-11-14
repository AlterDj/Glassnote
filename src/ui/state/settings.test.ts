import { describe, expect, it } from 'vitest';
import { parseMyWords } from './settings';

describe('My words', () => {
  it('splits on commas, semicolons and new lines, and drops blanks and repeats', () => {
    expect(parseMyWords('Dhruv, Glassnote;\nMüller ,, dhruv')).toEqual(['Dhruv', 'Glassnote', 'Müller']);
    expect(parseMyWords('  ')).toEqual([]);
  });
});
