/** Copying things on the page: fresh copies, the text they carry, and the copy kept to paste. */

import { blocksText } from './blocks';
import { transformElement } from './elements';
import { toTSV } from './table/edit';
import { newId, type SceneElement } from './types';
import { renameGroups } from './groups';

/**
 * Copies of some things, moved by (dx, dy), each with a new id. Handwriting in a copied
 * table goes with the copy; handwriting copied without its table stands on its own.
 * Copies are never locked. `ids` maps each original id to its copy's.
 */
export function cloneElements(
  els: readonly SceneElement[],
  dx: number,
  dy: number,
): { copies: SceneElement[]; ids: Map<string, string> } {
  const ids = new Map<string, string>();
  for (const el of els) ids.set(el.id, newId());
  const move = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
  // Copies stay grouped among themselves, in groups of their own.
  const copies = renameGroups(els, newId).map((el) => {
    const copy = {
      ...(dx || dy ? transformElement(el, move) : el),
      id: ids.get(el.id)!,
      locked: undefined,
    } as SceneElement;
    if (copy.type === 'stroke' && copy.anchor) {
      const table = ids.get(copy.anchor.table);
      if (table && els.some((e) => e.id === copy.anchor!.table && e.type === 'table'))
        copy.anchor = { ...copy.anchor, table };
      else delete copy.anchor;
    }
    if (copy.type === 'shape') {
      // A connector copied with what it joins joins the copies; otherwise its end lets go.
      for (const key of ['start', 'end'] as const) {
        const at = copy[key];
        if (!at) continue;
        const to = ids.get(at.id);
        if (to) copy[key] = { ...at, id: to };
        else delete copy[key];
      }
    }
    return copy;
  });
  return { copies, ids };
}

/**
 * The text that copied things carry, for pasting into other apps: what text boxes and
 * notes say, and tables as tab-separated rows. Empty when there is no text in them.
 */
export function clipboardText(els: readonly SceneElement[]): string {
  const parts: string[] = [];
  for (const el of els) {
    if ((el.type === 'text' || el.type === 'sticky') && el.text.trim()) parts.push(blocksText(el.text, el.blocks));
    else if (el.type === 'table') parts.push(toTSV(el));
  }
  return parts.join('\n\n');
}

let stash: { elements: SceneElement[]; text: string } | null = null;

/**
 * Keep a copy to paste back. The system clipboard gets `text`; when the same text comes
 * back on paste, it was this copy, so the things themselves are pasted, not just words.
 */
export function stashCopy(elements: SceneElement[], text: string): void {
  stash = { elements, text };
}

/** The things copied last, if what is being pasted is what was copied then. */
export function stashFor(text: string | null | undefined): SceneElement[] | null {
  if (!stash || text === null || text === undefined) return null;
  return text.replace(/\r\n?/g, '\n') === stash.text ? stash.elements : null;
}

/** What goes on the clipboard as text when copied things have none of their own. */
export function copyMarker(count: number): string {
  return count === 1 ? 'Glassnote: 1 thing' : `Glassnote: ${count} things`;
}
