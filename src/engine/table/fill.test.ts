import { describe, expect, it } from 'vitest';
import { TABLE_FILLS, tableFillColor } from './fill';

describe('table fills', () => {
  it('gives tables a card by default, light or dark with the paper', () => {
    expect(tableFillColor(undefined, false)).toBe('#ffffff');
    expect(tableFillColor(undefined, true)).toBe(TABLE_FILLS[0].dark);
    expect(tableFillColor('mystery', false)).toBe('#ffffff');
  });

  it('can be tinted or left clear', () => {
    expect(tableFillColor('blue', false)).toBe('#e2edff');
    expect(tableFillColor('none', false)).toBeNull();
  });
});
