import { describe, expect, it } from 'vitest';
import type { SceneElement } from '@/engine/types';
import { mergeDetails, mergeElements, noteKey, printsOf, type Details } from './merge';

/** An element with some value that can change. */
const el = (id: string, v = 0) => ({ id, type: 'stroke', size: v, points: [0, 0, 1] }) as unknown as SceneElement;
const show = (els: SceneElement[]) => els.map((e) => `${e.id}${(e as unknown as { size: number }).size || ''}`);
const base = [el('a'), el('b'), el('c')];
const prints = printsOf(base);

describe('merging two versions of a note', () => {
  it('keeps what each side added', () => {
    const out = mergeElements(prints, [...base, el('mine')], [...base, el('theirs')], true);
    expect(show(out)).toEqual(['a', 'b', 'c', 'mine', 'theirs']);
  });

  it('something deleted on one side goes, unless the other changed it', () => {
    expect(show(mergeElements(prints, [el('a'), el('c')], base, false))).toEqual(['a', 'c']);
    expect(show(mergeElements(prints, base, [el('a'), el('c')], true))).toEqual(['a', 'c']);
    expect(show(mergeElements(prints, [el('a'), el('c')], [el('a'), el('b', 2), el('c')], true))).toEqual([
      'a',
      'b2',
      'c',
    ]);
  });

  it('takes the side that changed an element, and the later when both did', () => {
    const mine = [el('a', 1), el('b', 1), el('c')];
    const theirs = [el('a'), el('b', 2), el('c', 2)];
    expect(show(mergeElements(prints, mine, theirs, true))).toEqual(['a1', 'b1', 'c2']);
    expect(show(mergeElements(prints, mine, theirs, false))).toEqual(['a1', 'b2', 'c2']);
  });

  it('keeps a new stacking order from either side', () => {
    const moved = [el('c'), el('a'), el('b')];
    expect(show(mergeElements(prints, moved, [...base, el('new')], false))).toEqual(['c', 'new', 'a', 'b']);
    expect(show(mergeElements(prints, [...base, el('new')], moved, true))).toEqual(['c', 'new', 'a', 'b']);
  });

  it('with nothing remembered, keeps all of both', () => {
    expect(show(mergeElements(null, [el('a'), el('m')], [el('a', 2), el('t')], false))).toEqual(['a2', 'm', 't']);
  });

  it('merging again changes nothing', () => {
    const theirs = [el('a'), el('c'), el('t')];
    const once = mergeElements(prints, [...base, el('m')], theirs, true);
    expect(show(mergeElements(prints, once, theirs, true))).toEqual(show(once));
  });
});

describe('merging details', () => {
  const was: Details = { title: 'Plan', folderId: null, pinned: false, paper: { color: '#fff' } as Details['paper'] };
  const still = { mine: false, theirs: false };

  it('a rename here and a pin there both stay', () => {
    const out = mergeDetails(noteKey(was), { ...was, title: 'Plan B' }, { ...was, pinned: true }, false, still);
    expect(out).toMatchObject({ title: 'Plan B', pinned: true });
  });

  it('the later name wins when both renamed it', () => {
    const [a, b] = [
      { ...was, title: 'A' },
      { ...was, title: 'B' },
    ];
    expect(mergeDetails(noteKey(was), a, b, true, still).title).toBe('A');
    expect(mergeDetails(noteKey(was), a, b, false, still).title).toBe('B');
  });

  it('a note in the trash there but written in here comes back', () => {
    const trashed = { ...was, deletedAt: 5 };
    expect(mergeDetails(noteKey(was), was, trashed, false, still).deletedAt).toBe(5);
    expect(mergeDetails(noteKey(was), was, trashed, false, { mine: true, theirs: false }).deletedAt).toBeNull();
  });
});
