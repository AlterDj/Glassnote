// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { caretOverflow, undoScroll } from './caret';

const rect = (left: number, top: number, w = 1, h = 20) =>
  ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top }) as DOMRect;

/** A caret inside `field` at this place on screen. */
function caretAt(field: HTMLElement, at: DOMRect) {
  const range = {
    endContainer: field.firstChild ?? field,
    getClientRects: () => [at],
    getBoundingClientRect: () => at,
  };
  vi.spyOn(window, 'getSelection').mockReturnValue({ rangeCount: 1, getRangeAt: () => range } as unknown as Selection);
}

afterEach(() => vi.restoreAllMocks());

describe('following the caret', () => {
  const host = rect(0, 0, 1000, 600);
  const field = document.createElement('div');
  field.textContent = 'typed';

  it('says how far past an edge the caret is, keeping a margin', () => {
    caretAt(field, rect(990, 300));
    expect(caretOverflow(field, host)).toEqual({ dx: 23, dy: 0 });
    caretAt(field, rect(10, 5));
    expect(caretOverflow(field, host)).toEqual({ dx: -22, dy: -27 });
    caretAt(field, rect(500, 300));
    expect(caretOverflow(field, host)).toEqual({ dx: 0, dy: 0 });
  });

  it('ignores a caret somewhere else, or with no box', () => {
    caretAt(document.createElement('div'), rect(990, 300));
    expect(caretOverflow(field, host)).toEqual({ dx: 0, dy: 0 });
    caretAt(field, rect(0, 0, 0, 0));
    expect(caretOverflow(field, host)).toEqual({ dx: 0, dy: 0 });
  });

  it('puts back a scroll of anything around the canvas, and nothing else', () => {
    const outer = document.createElement('div');
    const canvas = document.createElement('div');
    const aside = document.createElement('div');
    outer.append(canvas);
    outer.scrollLeft = 587;
    aside.scrollTop = 40;
    undoScroll({ target: outer } as unknown as Event, canvas);
    undoScroll({ target: aside } as unknown as Event, canvas);
    expect(outer.scrollLeft).toBe(0);
    expect(aside.scrollTop).toBe(40);
  });
});
