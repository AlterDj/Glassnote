import type { SceneElement } from '@/engine/types';
import type { NoteMeta } from '@/lib/storage/db';
import { fingerprint, stable } from './stable';

/**
 * One note out of two versions of it, so a note changed on two devices stays one note.
 * Every stroke, text box and picture has an id, and a device remembers a fingerprint of
 * each from the last time it was in step (the base). From that it can tell what each
 * side added, changed or took away, and do both.
 */

/** Each element's id and fingerprint, bottom to top. */
export type Prints = [id: string, print: string][];

export const printsOf = (elements: readonly SceneElement[]): Prints =>
  elements.map((el) => [el.id, fingerprint(stable(el))]);

/** What of a note's details syncs (not where it is looked at: that stays per device). */
export type Details = Pick<NoteMeta, 'title' | 'folderId' | 'pinned' | 'paper'> & { deletedAt?: number | null };
export const noteKey = (n: Details) => stable([n.title, n.folderId ?? null, !!n.pinned, n.deletedAt ?? null, n.paper]);

/** Both sides still had these in the same order? */
function inOrder(ids: readonly string[], base: Prints): boolean {
  const here = new Set(ids);
  const was = new Set(base.map(([id]) => id));
  const before = base.filter(([id]) => here.has(id)).map(([id]) => id);
  const now = ids.filter((id) => was.has(id));
  return now.every((id, i) => id === before[i]);
}

/**
 * Both versions' elements as one list. Something added on either side is kept; something
 * deleted on one side goes, unless the other changed it since; something changed on both
 * takes the later version. Without a base nothing can be told to be deleted, so all of
 * both is kept.
 */
export function mergeElements(
  base: Prints | null,
  mine: readonly SceneElement[],
  theirs: readonly SceneElement[],
  mineIsLater: boolean,
): SceneElement[] {
  const was = base && new Map(base);
  const here = new Map(mine.map((el) => [el.id, el]));
  const there = new Map(theirs.map((el) => [el.id, el]));
  const prints = { mine: new Map(printsOf(mine)), theirs: new Map(printsOf(theirs)) };

  const pick = (id: string): SceneElement | null => {
    const a = here.get(id);
    const b = there.get(id);
    const before = was?.get(id);
    const aChanged = prints.mine.get(id) !== before;
    const bChanged = prints.theirs.get(id) !== before;
    if (a && b) {
      if (prints.mine.get(id) === prints.theirs.get(id)) return a;
      if (before !== undefined && aChanged !== bChanged) return aChanged ? a : b;
      return mineIsLater ? a : b;
    }
    // Only on one side: new there, or deleted on the other.
    if (a) return before === undefined || aChanged ? a : null;
    return before === undefined || bChanged ? b! : null;
  };

  // One side gives the order: the one that changed it, or else the account's.
  const mineMoved = was ? !inOrder([...here.keys()], base) : mineIsLater;
  const theirsMoved = was ? !inOrder([...there.keys()], base) : !mineIsLater;
  const lead = mineMoved && (!theirsMoved || mineIsLater) ? mine : theirs;
  const other = lead === mine ? theirs : mine;
  const leading = new Set(lead.map((el) => el.id));
  // What only the other side has goes just above what it sat on there.
  const above = new Map<string | null, string[]>();
  let anchor: string | null = null;
  for (const { id } of other) {
    if (leading.has(id)) anchor = id;
    else above.set(anchor, [...(above.get(anchor) ?? []), id]);
  }
  const order = [...(above.get(null) ?? []), ...lead.flatMap((el) => [el.id, ...(above.get(el.id) ?? [])])];
  return order.map(pick).filter((el) => el !== null);
}

/**
 * Both versions' details as one, each on its own: the one that changed, or the later
 * when both did. A note put in the trash on one side but written in on the other is
 * wanted, and comes back out.
 */
export function mergeDetails(
  baseKey: string | null,
  mine: Details,
  theirs: Details,
  mineIsLater: boolean,
  wroteIn: { mine: boolean; theirs: boolean },
): Details {
  const was = baseKey ? (JSON.parse(baseKey) as unknown[]) : null;
  const pick = <T>(i: number, a: T, b: T): T => {
    if (!was) return mineIsLater ? a : b;
    const before = stable(was[i]);
    const aChanged = stable(a) !== before;
    const bChanged = stable(b) !== before;
    return aChanged && (!bChanged || mineIsLater) ? a : b;
  };
  let deletedAt = pick(3, mine.deletedAt ?? null, theirs.deletedAt ?? null);
  if (deletedAt !== null) {
    if (!mine.deletedAt && wroteIn.mine) deletedAt = null;
    if (!theirs.deletedAt && wroteIn.theirs) deletedAt = null;
  }
  return {
    title: pick(0, mine.title, theirs.title),
    folderId: pick(1, mine.folderId ?? null, theirs.folderId ?? null),
    pinned: pick(2, !!mine.pinned, !!theirs.pinned),
    deletedAt,
    paper: pick(4, mine.paper, theirs.paper),
  };
}
