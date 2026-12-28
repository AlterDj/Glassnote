import { describe, expect, it } from 'vitest';
import { RELEASES, releaseDay, releaseYear } from './changes';

describe("what's new", () => {
  it('lists releases newest first, one per day, each with something in it', () => {
    const dates = RELEASES.map((r) => r.date);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(new Set(dates).size).toBe(dates.length);
    for (const r of RELEASES) {
      expect(r.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.changes.length).toBeGreaterThan(0);
    }
  });

  it('shows dates the way people read them', () => {
    expect(releaseDay('2026-12-28')).toBe('28 December');
    expect(releaseYear('2026-12-28')).toBe('2026');
  });
});
