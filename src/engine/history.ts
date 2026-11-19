import type { Paper, SceneElement } from './types';

export type Patch =
  | { op: 'add'; el: SceneElement; index: number }
  | { op: 'remove'; el: SceneElement; index: number }
  /** Same element (same id), new contents: moved, resized, recoloured, retyped. */
  | { op: 'update'; before: SceneElement; after: SceneElement }
  /** The paper changed with the writing (page size or flow): undo puts both back. */
  | { op: 'paper'; before: Paper; after: Paper };

/** The ordered list of everything on the canvas. Later elements draw on top. */
export class Scene {
  elements: SceneElement[] = [];

  /** Append an element and return the patch that describes it. */
  add(el: SceneElement): Patch {
    const patch: Patch = { op: 'add', el, index: this.elements.length };
    this.apply(patch);
    return patch;
  }

  /** Remove an element and return the patch that describes it; null if it is not in the scene. */
  remove(el: SceneElement): Patch | null {
    const index = this.elements.indexOf(el);
    if (index < 0) return null;
    const patch: Patch = { op: 'remove', el, index };
    this.apply(patch);
    return patch;
  }

  /** Insert an element at a position in the stacking order and return its patch. */
  insert(el: SceneElement, index: number): Patch {
    const patch: Patch = { op: 'add', el, index };
    this.apply(patch);
    return patch;
  }

  /** Swap an element for a changed copy with the same id, keeping its place in the stack. */
  replace(before: SceneElement, after: SceneElement): Patch | null {
    if (this.indexOfId(before.id) < 0) return null;
    const patch: Patch = { op: 'update', before, after };
    this.apply(patch);
    return patch;
  }

  byId(id: string): SceneElement | undefined {
    return this.elements[this.indexOfId(id)];
  }

  apply(p: Patch): void {
    if (p.op === 'add') this.elements.splice(p.index, 0, p.el);
    else if (p.op === 'remove') this.removeById(p.el.id);
    else if (p.op === 'update') this.swap(p.before.id, p.after);
  }

  revert(p: Patch): void {
    if (p.op === 'add') this.removeById(p.el.id);
    else if (p.op === 'remove') this.elements.splice(p.index, 0, p.el);
    else if (p.op === 'update') this.swap(p.after.id, p.before);
  }

  private indexOfId(id: string): number {
    return this.elements.findIndex((e) => e.id === id);
  }

  private swap(id: string, el: SceneElement): void {
    const i = this.indexOfId(id);
    if (i >= 0) this.elements[i] = el;
  }

  private removeById(id: string): void {
    const i = this.indexOfId(id);
    if (i >= 0) this.elements.splice(i, 1);
  }
}

/** Undo/redo as stacks of patch groups; one group = one user action. */
export class History {
  private undoStack: Patch[][] = [];
  private redoStack: Patch[][] = [];

  constructor(private limit = 300) {}

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  /** Record an action that has already been applied to the scene. */
  commit(patches: Patch[]): void {
    if (patches.length === 0) return;
    this.undoStack.push(patches);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  /** Undo the last action; a paper change in it is handed to `paper`. */
  undo(scene: Scene, paper?: (p: Paper) => void): boolean {
    const group = this.undoStack.pop();
    if (!group) return false;
    for (let i = group.length - 1; i >= 0; i--) {
      const p = group[i];
      if (p.op === 'paper') paper?.(p.before);
      else scene.revert(p);
    }
    this.redoStack.push(group);
    return true;
  }

  redo(scene: Scene, paper?: (p: Paper) => void): boolean {
    const group = this.redoStack.pop();
    if (!group) return false;
    for (const p of group) {
      if (p.op === 'paper') paper?.(p.after);
      else scene.apply(p);
    }
    this.undoStack.push(group);
    return true;
  }

  clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
  }
}
