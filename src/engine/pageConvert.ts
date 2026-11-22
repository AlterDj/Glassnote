/**
 * Turning a note into the other kind, as a copy: an endless canvas laid out onto pages,
 * or pages poured back onto a canvas. The original note is never touched.
 */

import { applyToPoint, transformElement, type Similarity } from './elements';
import { boundsOf, unionBounds } from './geometry';
import { MM, pageGuides, pageRect, type PageSetup } from './pageSetup';
import type { Bounds, SceneElement } from './types';

/** What moves together: a table with the handwriting in its cells, or one element. */
function units(elements: readonly SceneElement[]): SceneElement[][] {
  const inTables = new Map<string, SceneElement[]>();
  for (const el of elements) {
    if (el.type === 'stroke' && el.anchor) {
      const list = inTables.get(el.anchor.table) ?? [];
      list.push(el);
      inTables.set(el.anchor.table, list);
    }
  }
  const out: SceneElement[][] = [];
  for (const el of elements) {
    if (el.type === 'stroke' && el.anchor && elements.some((t) => t.id === el.anchor!.table)) continue;
    out.push(el.type === 'table' ? [el, ...(inTables.get(el.id) ?? [])] : [el]);
  }
  return out;
}

/**
 * A canvas's writing laid onto pages: scaled down (never up) to fit across the page's
 * writing area, then poured down the pages in reading order. Anything that would
 * straddle a page break moves to the top of the next page, and everything after it
 * moves on with it, so nothing is cut and nothing overlaps more than it did. Something
 * taller than a page is shrunk to fit one.
 */
export function layOntoPages(
  elements: readonly SceneElement[],
  setup: PageSetup,
): { elements: SceneElement[]; pages: number } {
  const all = unionBounds(elements);
  if (!all) return { elements: [], pages: Math.max(1, setup.minPages) };
  const g = pageGuides(setup);
  const left = 12 * MM;
  const innerW = g.w - left * 2;
  const top = g.top;
  const innerH = g.bottom - g.top;
  const k = Math.min(1, innerW / Math.max(1, all.maxX - all.minX));

  const groups = units(elements)
    .map((els) => ({ els, b: unionBounds(els)! }))
    .sort((a, b) => a.b.minY - b.b.minY || a.b.minX - b.b.minX);

  const placed = new Map<string, SceneElement>();
  let offset = 0;
  let lastPage = 0;
  for (const { els, b } of groups) {
    const h = (b.maxY - b.minY) * k;
    let rel = (b.minY - all.minY) * k + offset;
    let slot = Math.floor(rel / innerH);
    let local = rel - slot * innerH;
    let shrink = 1;
    if (h > innerH) {
      // Taller than a page: it starts a page of its own, shrunk to fit.
      if (local > 0) {
        offset += (slot + 1) * innerH - rel;
        slot += 1;
        rel = slot * innerH;
        local = 0;
      }
      shrink = innerH / h;
      offset += innerH - h;
    } else if (local + h > innerH) {
      // Would straddle a page break: it moves to the top of the next page.
      const push = (slot + 1) * innerH - rel;
      offset += push;
      slot += 1;
      local = 0;
    }
    const r = pageRect(setup, slot);
    const sim: Similarity = {
      ox: all.minX,
      oy: b.minY,
      scale: k,
      rotation: 0,
      dx: r.minX + left - all.minX,
      dy: r.minY + top + local - b.minY,
    };
    for (const el of els) {
      let next = transformElement(el, sim);
      if (shrink < 1) {
        const [x0, y0] = applyToPoint(sim, b.minX, b.minY);
        next = transformElement(next, { ox: x0, oy: y0, scale: shrink, rotation: 0, dx: 0, dy: 0 });
      }
      placed.set(el.id, next);
    }
    lastPage = Math.max(lastPage, slot);
  }
  return { elements: elements.map((el) => placed.get(el.id) ?? el), pages: Math.max(setup.minPages, lastPage + 1) };
}

/** The bounds of each element, for tests and checks. */
export function boundsList(elements: readonly SceneElement[]): Bounds[] {
  return elements.map(boundsOf);
}
