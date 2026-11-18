import { describe, expect, it } from 'vitest';
import { TABLE_FILLS, tableFillColor } from './fill';

describe('table fills', () => {
  it('gives tables a card by default, light or dark with the paper', () => {
    expect(tableFillColor(undefined, false)).toBe('#f2f4f8');
    expect(tableFillColor(undefined, true)).toBe(TABLE_FILLS[0].dark);
    expect(tableFillColor('mystery', false)).toBe('#f2f4f8');
  });

  it('can be tinted or left clear', () => {
    expect(tableFillColor('blue', false)).toBe('#e2edff');
    expect(tableFillColor('none', false)).toBeNull();
  });
});

describe('the table card', () => {
  it('stands out from every paper, light or dark', async () => {
    const { PAPER_COLORS } = await import('../pens');
    const { isDarkColor } = await import('../types');
    for (const p of PAPER_COLORS) {
      expect(tableFillColor('card', isDarkColor(p.color)), p.label).not.toBe(p.color);
    }
  });
});
