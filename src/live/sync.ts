/**
 * Keeping a board the same on several devices: what changed since the last look, as a
 * small message, and applying such a message. The engine makes a new element object
 * for every change, so "changed" is simply "not the same object as before".
 */

import type { Paper, SceneElement } from '../engine/types';

/** One device's change to a board. */
export interface Change {
  /** New or changed elements, each with the element it sits above (null: at the bottom). */
  upserts: { el: SceneElement; after: string | null }[];
  /** Elements taken away, by id. */
  removes: string[];
  /** The whole stacking order, only when something was moved up or down. */
  order?: string[];
  /** The paper, when it changed. */
  paper?: Paper;
}

/** What changed from `before` to `after`; null when nothing did. */
export function diff(
  before: readonly SceneElement[],
  after: readonly SceneElement[],
  paperBefore?: Paper,
  paperAfter?: Paper,
): Change | null {
  const was = new Map(before.map((el) => [el.id, el]));
  const now = new Set(after.map((el) => el.id));
  const upserts: Change['upserts'] = [];
  after.forEach((el, i) => {
    if (was.get(el.id) !== el) upserts.push({ el, after: i > 0 ? after[i - 1].id : null });
  });
  const removes = before.filter((el) => !now.has(el.id)).map((el) => el.id);
  // Only a real reordering of what was already there needs the whole order.
  const oldOrder = before.filter((el) => now.has(el.id)).map((el) => el.id);
  const newOrder = after.filter((el) => was.has(el.id)).map((el) => el.id);
  const reordered = oldOrder.some((id, i) => newOrder[i] !== id);
  const change: Change = { upserts, removes };
  if (reordered) change.order = after.map((el) => el.id);
  if (paperAfter && paperAfter !== paperBefore) change.paper = paperAfter;
  return upserts.length || removes.length || reordered || change.paper ? change : null;
}

/**
 * The elements with a change applied. Applying the same change twice gives the same
 * result, so a device may safely receive its own change back.
 */
export function applyChange(elements: readonly SceneElement[], c: Change): SceneElement[] {
  const gone = new Set(c.removes);
  const out = elements.filter((el) => !gone.has(el.id));
  for (const { el, after } of c.upserts) {
    const at = out.findIndex((x) => x.id === el.id);
    if (at >= 0) {
      out[at] = el;
      continue;
    }
    const prev = after === null ? -1 : out.findIndex((x) => x.id === after);
    // Above the element it followed there; on top if that one is not here.
    if (after !== null && prev < 0) out.push(el);
    else out.splice(prev + 1, 0, el);
  }
  if (c.order) {
    const rank = new Map(c.order.map((id, i) => [id, i]));
    // Anything the order does not know (added here meanwhile) keeps its place on top.
    const known = out.filter((el) => rank.has(el.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
    const rest = out.filter((el) => !rank.has(el.id));
    return [...known, ...rest];
  }
  return out;
}

/** The pictures a change needs, by asset id. */
export function assetsIn(c: Change): string[] {
  const ids = new Set<string>();
  for (const { el } of c.upserts) if (el.type === 'image') ids.add(el.assetId);
  return [...ids];
}
