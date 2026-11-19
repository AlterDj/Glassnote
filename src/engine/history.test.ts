import { describe, expect, it } from 'vitest';
import { History, Scene } from './history';
import type { StrokeElement } from './types';

const stroke = (id: string): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fountain',
  color: '#000',
  size: 3,
  points: [0, 0, 0.5],
});

const ids = (s: Scene) => s.elements.map((e) => e.id);

describe('History', () => {
  it('undoes and redoes in order', () => {
    const scene = new Scene();
    const history = new History();
    for (const id of ['a', 'b', 'c']) history.commit([scene.add(stroke(id))]);

    expect(history.undo(scene)).toBe(true);
    expect(history.undo(scene)).toBe(true);
    expect(ids(scene)).toEqual(['a']);

    expect(history.redo(scene)).toBe(true);
    expect(ids(scene)).toEqual(['a', 'b']);
    expect(history.canRedo).toBe(true);
  });

  it('drops the redo stack when something new is drawn', () => {
    const scene = new Scene();
    const history = new History();
    history.commit([scene.add(stroke('a'))]);
    history.commit([scene.add(stroke('b'))]);
    history.undo(scene);
    history.commit([scene.add(stroke('c'))]);

    expect(history.canRedo).toBe(false);
    expect(history.redo(scene)).toBe(false);
    expect(ids(scene)).toEqual(['a', 'c']);
  });

  it('restores a removed element at its original position', () => {
    const scene = new Scene();
    const history = new History();
    const [a, b, c] = ['a', 'b', 'c'].map(stroke);
    for (const el of [a, b, c]) scene.add(el);

    const patch = { op: 'remove' as const, el: b, index: 1 };
    scene.apply(patch);
    history.commit([patch]);
    expect(ids(scene)).toEqual(['a', 'c']);

    history.undo(scene);
    expect(ids(scene)).toEqual(['a', 'b', 'c']);
  });

  it('reports nothing to undo on an empty history and respects its limit', () => {
    const scene = new Scene();
    const history = new History(2);
    expect(history.undo(scene)).toBe(false);

    for (const id of ['a', 'b', 'c']) history.commit([scene.add(stroke(id))]);
    expect(history.undo(scene)).toBe(true);
    expect(history.undo(scene)).toBe(true);
    expect(history.undo(scene)).toBe(false);
    expect(ids(scene)).toEqual(['a']);
  });
});

describe('a paper change in an undo step', () => {
  it('hands the paper back on undo and forward on redo', () => {
    const scene = new Scene();
    const history = new History();
    const before = { color: '#fff', pattern: 'dots' as const };
    const after = { color: '#fff', pattern: 'ruled' as const };
    history.commit([scene.add(stroke('a')), { op: 'paper', before, after }]);
    const seen: string[] = [];
    history.undo(scene, (p) => seen.push(p.pattern));
    expect(scene.elements).toHaveLength(0);
    history.redo(scene, (p) => seen.push(p.pattern));
    expect(scene.elements).toHaveLength(1);
    expect(seen).toEqual(['dots', 'ruled']);
  });
});
