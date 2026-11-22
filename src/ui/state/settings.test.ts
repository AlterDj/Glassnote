import { describe, expect, it } from 'vitest';
import { parseMyWords } from './settings';

describe('My words', () => {
  it('splits on commas, semicolons and new lines, and drops blanks and repeats', () => {
    expect(parseMyWords('Dhruv, Glassnote;\nMüller ,, dhruv')).toEqual(['Dhruv', 'Glassnote', 'Müller']);
    expect(parseMyWords('  ')).toEqual([]);
  });
});

import { shadesOf } from '@/constants/palettes';

describe('colour shades', () => {
  it('runs from lighter to darker through the colour itself', () => {
    const s = shadesOf('#808080');
    expect(s).toHaveLength(5);
    expect(s[2]).toBe('#808080');
    expect(parseInt(s[0].slice(1, 3), 16)).toBeGreaterThan(128);
    expect(parseInt(s[4].slice(1, 3), 16)).toBeLessThan(128);
    expect(shadesOf('ink')).toEqual([]);
  });
});
