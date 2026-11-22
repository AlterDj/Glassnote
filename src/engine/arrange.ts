/** Arranging things on the page: their stacking order (and, later, alignment). */

/**
 * The stacking order after moving the chosen ids one step towards the front (1) or the
 * back (-1). Each run of chosen things hops over the one unchosen thing next to it, so
 * they keep their order among themselves. Things already at the very front (or back) stay.
 */
export function stepOrder(order: readonly string[], chosen: ReadonlySet<string>, dir: 1 | -1): string[] {
  if (dir === -1) return stepOrder([...order].reverse(), chosen, 1).reverse();
  const out = order.slice();
  for (let i = out.length - 2; i >= 0; i--) {
    if (!chosen.has(out[i]) || chosen.has(out[i + 1])) continue;
    let start = i;
    while (start > 0 && chosen.has(out[start - 1])) start--;
    const run = out.slice(start, i + 1);
    out.splice(start, run.length + 1, out[i + 1], ...run);
    i = start;
  }
  return out;
}
