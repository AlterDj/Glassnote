import { describe, expect, it } from 'vitest';
import { join, PART_BYTES, split } from './blobs';

const bytes = (n: number) => new Uint8Array(n).map((_, i) => (i * 31) & 0xff);

describe('files cut into parts small enough for Firestore', () => {
  it('cuts at the part size and joins back exactly', () => {
    for (const n of [0, 1, PART_BYTES, PART_BYTES + 1, PART_BYTES * 3 + 17]) {
      const original = bytes(n);
      const parts = split(original);
      expect(parts.length).toBe(Math.max(1, Math.ceil(n / PART_BYTES)));
      expect(parts.every((p) => p.length <= PART_BYTES)).toBe(true);
      expect(join(parts)).toEqual(original);
    }
  });

  it('a large picture, in small parts', () => {
    const picture = bytes(5_000_000);
    const parts = split(picture, 1000);
    expect(parts).toHaveLength(5000);
    expect(join(parts)).toEqual(picture);
  });
});
