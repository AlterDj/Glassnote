import { describe, expect, it } from 'vitest';
import { CARDS } from './cards';
import { ILLUSTRATED } from '@/features/tutorial/components/illustrations';

describe('the tutorial', () => {
  it('has a short card with a picture for every feature, in a fixed order', () => {
    expect(CARDS.map((c) => c.art)).toEqual([
      'write',
      'move',
      'undo',
      'pen-mode',
      'shapes',
      'select',
      'scribble',
      'neat',
      'letters',
      'text',
      'tables',
      'pages',
      'focus',
    ]);
    for (const card of CARDS) {
      expect(card.title.length).toBeGreaterThan(2);
      expect(card.text.split(/\s+/).length, card.art).toBeLessThanOrEqual(18);
      expect(ILLUSTRATED).toContain(card.art);
    }
  });
});
