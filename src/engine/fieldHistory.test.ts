// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { FieldHistory } from './fieldHistory';

/** A field, a clock to move by hand, and a way to "type" into it as a key press would. */
function setup(html = '') {
  const field = document.createElement('div');
  field.contentEditable = 'true';
  field.innerHTML = html;
  document.body.appendChild(field);
  let t = 0;
  const history = new FieldHistory(field, () => t);
  const tick = async (ms = 100) => {
    t += ms;
    // Each key press is its own task.
    await Promise.resolve();
  };
  const type = async (text: string) => {
    for (const ch of text) {
      await tick();
      field.textContent = (field.textContent ?? '') + ch;
      caretAtEnd(field);
      history.record('insertText', ch);
    }
  };
  const backspace = async (n = 1) => {
    for (let i = 0; i < n; i++) {
      await tick();
      field.textContent = (field.textContent ?? '').slice(0, -1);
      caretAtEnd(field);
      history.record('deleteContentBackward', null);
    }
  };
  return { field, history, tick, type, backspace };
}

function caretAtEnd(field: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(field);
  range.collapse(false);
  const sel = window.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('FieldHistory', () => {
  it('undoes typing a word at a time, and redoes it', async () => {
    const { field, history, type } = setup();
    await type('hello world');
    expect(history.undo()).toBe(true);
    expect(field.textContent).toBe('hello ');
    expect(history.undo()).toBe(true);
    expect(field.textContent).toBe('');
    expect(history.undo()).toBe(false);
    expect(history.redo()).toBe(true);
    expect(field.textContent).toBe('hello ');
    expect(history.redo()).toBe(true);
    expect(field.textContent).toBe('hello world');
    expect(history.redo()).toBe(false);
  });

  it('a pause starts a new step, even mid-word', async () => {
    const { field, history, type, tick } = setup();
    await type('wri');
    await tick(1500);
    await type('te');
    history.undo();
    expect(field.textContent).toBe('wri');
  });

  it('keeps a run of deleting as one step, apart from the typing before it', async () => {
    const { field, history, type, backspace } = setup();
    await type('notes');
    await backspace(3);
    expect(field.textContent).toBe('no');
    history.undo();
    expect(field.textContent).toBe('notes');
  });

  it('a new change after undoing drops what could have been redone', async () => {
    const { field, history, type } = setup();
    await type('one two');
    history.undo();
    await type('three');
    expect(field.textContent).toBe('one three');
    expect(history.canRedo).toBe(false);
    history.undo();
    expect(field.textContent).toBe('one ');
  });

  it('changes made by one key press are one step', async () => {
    const { field, history, tick } = setup('<div>first</div>');
    await tick();
    // As Enter in a list does: a new paragraph, then the list's kind for it.
    field.innerHTML = '<div>first</div><div><br></div>';
    history.record();
    field.innerHTML = '<div>first</div><div data-k="bullet"><br></div>';
    history.record();
    history.undo();
    expect(field.innerHTML).toBe('<div>first</div>');
    history.redo();
    expect(field.innerHTML).toBe('<div>first</div><div data-k="bullet"><br></div>');
  });

  it('puts the caret back where it was', async () => {
    const { field, history, tick } = setup('<div>alpha</div><div>beta</div>');
    await tick();
    const second = field.children[1].firstChild!;
    window.getSelection()!.setBaseAndExtent(second, 2, second, 2);
    history.record();
    await tick();
    field.innerHTML = '<div>alpha</div><div>be-ta</div>';
    window.getSelection()!.setBaseAndExtent(field.children[1].firstChild!, 3, field.children[1].firstChild!, 3);
    history.record();
    history.undo();
    const sel = window.getSelection()!;
    expect(sel.anchorNode).toBe(field.children[1].firstChild);
    expect(sel.anchorOffset).toBe(2);
  });
});
