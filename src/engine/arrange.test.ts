import { describe, expect, it } from 'vitest';
import { stepOrder } from './arrange';

const order = ['a', 'b', 'c', 'd', 'e'];

describe('moving things one step in the stack', () => {
  it('moves one thing just above the next', () => {
    expect(stepOrder(order, new Set(['b']), 1)).toEqual(['a', 'c', 'b', 'd', 'e']);
    expect(stepOrder(order, new Set(['d']), -1)).toEqual(['a', 'b', 'd', 'c', 'e']);
  });

  it('moves a run together and keeps its own order', () => {
    expect(stepOrder(order, new Set(['b', 'c']), 1)).toEqual(['a', 'd', 'b', 'c', 'e']);
    expect(stepOrder(order, new Set(['a', 'c']), 1)).toEqual(['b', 'a', 'd', 'c', 'e']);
  });

  it('leaves what is already at the front or the back', () => {
    expect(stepOrder(order, new Set(['e']), 1)).toEqual(order);
    expect(stepOrder(order, new Set(['a']), -1)).toEqual(order);
    expect(stepOrder(order, new Set(['d', 'e']), 1)).toEqual(order);
  });
});
