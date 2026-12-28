/**
 * Undo and redo for the field typed into. The browser's own undo can't be trusted there:
 * the field's lists, to-dos, Markdown shortcuts and pasted paragraphs change the markup
 * directly, which its undo knows nothing about, so it undid the wrong thing and lost redo.
 * This keeps the field's markup and caret after every change instead, and puts a whole
 * state back. Typing is kept a word at a time, and deleting in one run.
 */

/** Where the caret (or selection) was: a path of child indices from the field, and an offset. */
interface Point {
  path: number[];
  offset: number;
}

interface Snap {
  html: string;
  anchor: Point | null;
  focus: Point | null;
}

/** A pause longer than this starts a new undo step, even mid-word. */
const PAUSE_MS = 1000;
const LIMIT = 200;

function pointOf(root: Node, node: Node | null, offset: number): Point | null {
  if (!node || !root.contains(node)) return null;
  const path: number[] = [];
  for (let n: Node = node; n !== root; n = n.parentNode!) {
    path.unshift(Array.prototype.indexOf.call(n.parentNode!.childNodes, n) as number);
  }
  return { path, offset };
}

function nodeAt(root: Node, p: Point): { node: Node; offset: number } | null {
  let n: Node = root;
  for (const i of p.path) {
    const child = n.childNodes[i];
    if (!child) return null;
    n = child;
  }
  const size = n.nodeType === Node.TEXT_NODE ? (n.textContent ?? '').length : n.childNodes.length;
  return { node: n, offset: Math.min(p.offset, size) };
}

/** Which kind of change this is, for grouping: typing and deleting run on; anything else stands alone. */
function groupOf(kind: string | undefined): 'type' | 'delete' | null {
  if (kind === 'insertText' || kind === 'insertCompositionText') return 'type';
  if (kind?.startsWith('delete')) return 'delete';
  return null;
}

export class FieldHistory {
  private states: Snap[];
  private at = 0;
  private group: 'type' | 'delete' | null = null;
  private lastAt = 0;
  /** A space or new line was just typed: the next word is its own step. */
  private wordDone = false;
  /**
   * A change was kept in this same task. One key can change the field more than once (Enter
   * adds a paragraph, then gives it the list's kind), and those make one step.
   */
  private sameTask = false;

  constructor(
    private readonly field: HTMLElement,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.states = [this.snap()];
  }

  /** The field has just changed: keep its new state. `kind` is the input's inputType, `data` what it typed. */
  record(kind?: string, data?: string | null): void {
    const next = this.snap();
    const current = this.states[this.at];
    if (next.html === current.html) {
      current.anchor = next.anchor;
      current.focus = next.focus;
      return;
    }
    const group = groupOf(kind);
    const t = this.now();
    const runOn =
      (this.sameTask && this.at > 0) ||
      (group !== null &&
        group === this.group &&
        t - this.lastAt < PAUSE_MS &&
        this.at > 0 &&
        !(group === 'type' && this.wordDone && !/^\s*$/.test(data ?? '')));
    this.states.length = this.at + 1;
    if (runOn) {
      this.states[this.at] = next;
    } else {
      this.states.push(next);
      if (this.states.length > LIMIT) this.states.shift();
      this.at = this.states.length - 1;
    }
    if (!(this.sameTask && group === null)) {
      this.group = group;
      this.wordDone = group === 'type' && /\s$/.test(data ?? '');
    }
    this.lastAt = t;
    if (!this.sameTask) {
      this.sameTask = true;
      queueMicrotask(() => (this.sameTask = false));
    }
  }

  get canUndo(): boolean {
    return this.at > 0;
  }

  get canRedo(): boolean {
    return this.at < this.states.length - 1;
  }

  /** Put the state before the last step back; false if there is none. */
  undo(): boolean {
    if (!this.canUndo) return false;
    this.at -= 1;
    this.restore(this.states[this.at]);
    return true;
  }

  /** Put back the step last undone; false if there is none. */
  redo(): boolean {
    if (!this.canRedo) return false;
    this.at += 1;
    this.restore(this.states[this.at]);
    return true;
  }

  private snap(): Snap {
    const sel = this.field.ownerDocument.getSelection();
    return {
      html: this.field.innerHTML,
      anchor: sel ? pointOf(this.field, sel.anchorNode, sel.anchorOffset) : null,
      focus: sel ? pointOf(this.field, sel.focusNode, sel.focusOffset) : null,
    };
  }

  private restore(s: Snap): void {
    this.field.innerHTML = s.html;
    // The next thing typed starts a step of its own.
    this.group = null;
    const sel = this.field.ownerDocument.getSelection();
    if (!sel) return;
    const a = s.anchor && nodeAt(this.field, s.anchor);
    const f = s.focus && nodeAt(this.field, s.focus);
    if (a && f) {
      sel.setBaseAndExtent(a.node, a.offset, f.node, f.offset);
    } else {
      // No caret was kept: put it at the end.
      const range = this.field.ownerDocument.createRange();
      range.selectNodeContents(this.field);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
  }
}
