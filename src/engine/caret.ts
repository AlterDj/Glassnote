/**
 * How far the caret being typed sits past the edges of the canvas, in screen px, so the
 * page can slide along with it. Zero when it is in sight or cannot be found.
 */
export function caretOverflow(field: HTMLElement, host: DOMRect, margin = 32): { dx: number; dy: number } {
  const none = { dx: 0, dy: 0 };
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return none;
  const range = sel.getRangeAt(0);
  if (!field.contains(range.endContainer)) return none;
  const caret = range.getClientRects()[0] ?? range.getBoundingClientRect();
  // An empty line can report no box at all.
  if (!caret || (caret.width === 0 && caret.height === 0 && caret.x === 0 && caret.y === 0)) return none;
  let dx = 0;
  let dy = 0;
  if (caret.right > host.right - margin) dx = caret.right - (host.right - margin);
  else if (caret.left < host.left + margin) dx = caret.left - (host.left + margin);
  if (caret.top < host.top + margin) dy = caret.top - (host.top + margin);
  return { dx, dy };
}

/** A scroll event on something around the canvas: put it back, as the canvas is never scrolled. */
export function undoScroll(e: Event, host: HTMLElement): void {
  // The page itself scrolling reports the document, not an element.
  const t = e.target instanceof Document ? e.target.scrollingElement : e.target;
  if (!(t instanceof Element) || !t.contains(host)) return;
  if (t.scrollLeft !== 0) t.scrollLeft = 0;
  if (t.scrollTop !== 0) t.scrollTop = 0;
}
