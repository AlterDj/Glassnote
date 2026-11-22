/**
 * Groups: things that are picked, moved and arranged as one. Each thing lists the groups
 * it is in, innermost first, so a group of groups is one more id at the end.
 */

import type { SceneElement } from './types';

/** The outermost group a thing is in, if any. */
export const outerGroupOf = (el: SceneElement): string | undefined => el.groupIds?.[el.groupIds.length - 1];

/**
 * The ids to select for some picked ids: each grouped thing brings its whole outermost
 * group, except inside the group that has been stepped into (picked one at a time).
 */
export function expandToGroups(
  ids: readonly string[],
  els: readonly SceneElement[],
  entered: string | null = null,
): string[] {
  const wanted = new Set(ids);
  const groups = new Set<string>();
  for (const el of els) {
    if (!wanted.has(el.id)) continue;
    const outer = outerGroupOf(el);
    if (outer && outer !== entered) groups.add(outer);
  }
  if (groups.size === 0) return [...ids];
  return els
    .filter((el) => wanted.has(el.id) || (outerGroupOf(el) && groups.has(outerGroupOf(el)!)))
    .map((el) => el.id);
}

/** Things split into the units that move together: each outermost group, and each loose thing. */
export function unitsOf<T extends SceneElement>(els: readonly T[]): T[][] {
  const byGroup = new Map<string, T[]>();
  const out: T[][] = [];
  for (const el of els) {
    const g = outerGroupOf(el);
    if (!g) {
      out.push([el]);
      continue;
    }
    let unit = byGroup.get(g);
    if (!unit) {
      unit = [];
      byGroup.set(g, unit);
      out.push(unit);
    }
    unit.push(el);
  }
  return out;
}

/** A thing put in one more (outermost) group. */
export function inGroup<T extends SceneElement>(el: T, gid: string): T {
  return { ...el, groupIds: [...(el.groupIds ?? []), gid] };
}

/** A thing taken out of its outermost group. */
export function outOfGroup<T extends SceneElement>(el: T): T {
  if (!el.groupIds?.length) return el;
  const groupIds = el.groupIds.slice(0, -1);
  const next = { ...el, groupIds };
  if (groupIds.length === 0) delete (next as { groupIds?: string[] }).groupIds;
  return next;
}

/** Copies keep their grouping among themselves, under new group ids. */
export function renameGroups<T extends SceneElement>(els: readonly T[], makeId: () => string): T[] {
  const names = new Map<string, string>();
  return els.map((el) => {
    if (!el.groupIds?.length) return el;
    return {
      ...el,
      groupIds: el.groupIds.map((g) => {
        let n = names.get(g);
        if (!n) {
          n = makeId();
          names.set(g, n);
        }
        return n;
      }),
    };
  });
}
