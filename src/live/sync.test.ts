import { describe, expect, it } from 'vitest';
import type { ImageElement, Paper, SceneElement } from '../engine/types';
import { applyChange, assetsIn, diff } from './sync';

const pic = (id: string, cx = 0, asset = 'a'): ImageElement => ({
  id,
  type: 'image',
  cx,
  cy: 0,
  w: 10,
  h: 10,
  rotation: 0,
  assetId: asset,
});
const ids = (els: SceneElement[]) => els.map((e) => e.id);

describe('live sync', () => {
  it('finds nothing when nothing changed', () => {
    const els = [pic('a'), pic('b')];
    expect(diff(els, [...els])).toBeNull();
  });

  it('carries added, changed and removed elements, and lands them the same elsewhere', () => {
    const a = pic('a');
    const b = pic('b');
    const c = pic('c');
    const before = [a, b, c];
    const b2 = { ...b, cx: 50 };
    const d = pic('d');
    const after = [a, b2, d];
    const change = diff(before, after)!;
    expect(change.removes).toEqual(['c']);
    expect(change.upserts.map((u) => [u.el.id, u.after])).toEqual([
      ['b', 'a'],
      ['d', 'b'],
    ]);
    expect(change.order).toBeUndefined();
    const elsewhere = applyChange(before, change);
    expect(elsewhere).toEqual(after);
    // Received twice (its own change, echoed back): the same.
    expect(applyChange(elsewhere, change)).toEqual(after);
  });

  it('sends the whole order only when something moved up or down', () => {
    const [a, b, c] = [pic('a'), pic('b'), pic('c')];
    const change = diff([a, b, c], [c, a, b])!;
    expect(change.order).toEqual(['c', 'a', 'b']);
    expect(ids(applyChange([a, b, c], change))).toEqual(['c', 'a', 'b']);
  });

  it('puts a new element at the bottom or above the one it followed', () => {
    const [a, b] = [pic('a'), pic('b')];
    const z = pic('z');
    expect(ids(applyChange([a, b], diff([a, b], [z, a, b])!))).toEqual(['z', 'a', 'b']);
    // The element it followed is gone here: on top.
    expect(ids(applyChange([b], { upserts: [{ el: z, after: 'a' }], removes: [] }))).toEqual(['b', 'z']);
  });

  it('ends the same everywhere when two changes cross, in the order the host saw them', () => {
    const a = pic('a');
    const start = [a];
    const fromAnna = { upserts: [{ el: { ...a, cx: 10 }, after: null }], removes: [] };
    const fromBen = { upserts: [{ el: { ...a, cx: 20 }, after: null }], removes: [] };
    // The host applies Anna's then Ben's, and sends both to everyone in that order.
    const host = applyChange(applyChange(start, fromAnna), fromBen);
    // Anna had applied hers already; Ben had applied his. Each then gets both, in order.
    const anna = applyChange(applyChange(applyChange(start, fromAnna), fromAnna), fromBen);
    const ben = applyChange(applyChange(applyChange(start, fromBen), fromAnna), fromBen);
    expect(anna).toEqual(host);
    expect(ben).toEqual(host);
  });

  it('notices a paper change and the pictures a change needs', () => {
    const paper = { color: '#fff', pattern: 'grid' } as unknown as Paper;
    const next = { ...paper, color: '#000' } as Paper;
    expect(diff([], [], paper, next)?.paper).toBe(next);
    expect(diff([], [], paper, paper)).toBeNull();
    expect(
      assetsIn({
        upserts: [
          { el: pic('x', 0, 'p1'), after: null },
          { el: pic('y', 0, 'p1'), after: 'x' },
        ],
        removes: [],
      }),
    ).toEqual(['p1']);
  });
});
