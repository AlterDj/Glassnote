import type { SceneElement } from '@/engine/types';
import type { Folder, NoteMeta } from '@/lib/storage/db';
import { mergeElements } from './merge';
import { stable } from './stable';
import type { Local } from './types';

/**
 * Folding copies back into the one note they came from. Before notes were merged, each
 * device could leave a copy ("Plan (from your phone)"), and notes carried between devices
 * as files could end up in the account twice. This finds both, once, when a device joins
 * the account. Every device picks the same note to keep, so two folding at once agree.
 */

const COPY = /(?: \(from (?:your|this) (?:phone|tablet|computer)\))+$/;

export interface Fold {
  keep: NoteMeta;
  /** The kept note's elements with the copies' merged in; null when they added nothing. */
  elements: SceneElement[] | null;
  remove: NoteMeta[];
}

export interface Folds {
  notes: Fold[];
  folders: { keep: Folder; remove: Folder[] }[];
}

const oldest = (a: { createdAt: number; id: string }, b: { createdAt: number; id: string }) =>
  a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1);

function grouped<T>(items: readonly T[], key: (t: T) => string): T[][] {
  const groups = new Map<string, T[]>();
  for (const t of items) groups.set(key(t), [...(groups.get(key(t)) ?? []), t]);
  return [...groups.values()];
}

/** What would be folded, without changing anything. */
export async function findFolds(local: Pick<Local, 'listNotes' | 'elements' | 'listFolders'>): Promise<Folds> {
  const notes = (await local.listNotes()).filter((n) => !n.deletedAt).sort(oldest);
  const folds = new Map<string, Fold>();
  const gone = new Set<string>();

  // Copies named for the device they came from, into the note they share their elements with.
  for (const copy of notes.filter((n) => COPY.test(n.title))) {
    const title = copy.title.replace(COPY, '');
    const inCopy = await local.elements(copy.id);
    const ids = new Set(inCopy.map((el) => el.id));
    for (const note of notes) {
      if (note.title !== title) continue;
      const fold = folds.get(note.id);
      const now = fold?.elements ?? (await local.elements(note.id));
      if (ids.size > 0 && !now.some((el) => ids.has(el.id))) continue;
      const merged = mergeElements(null, now, inCopy, note.updatedAt >= copy.updatedAt);
      const added = stable(merged) !== stable(now);
      folds.set(note.id, {
        keep: note,
        elements: added ? merged : (fold?.elements ?? null),
        remove: [...(fold?.remove ?? []), copy],
      });
      gone.add(copy.id);
      break;
    }
  }

  // The same note twice: same title, same paper, same contents, and not empty.
  const left = notes.filter((n) => !gone.has(n.id) && !folds.has(n.id));
  for (const alike of grouped(left, (n) => stable([n.title, n.paper]))) {
    if (alike.length < 2) continue;
    const contents = new Map<string, string>();
    for (const n of alike) {
      const elements = await local.elements(n.id);
      if (elements.length) contents.set(n.id, stable(elements));
    }
    for (const same of grouped(
      alike.filter((n) => contents.has(n.id)),
      (n) => contents.get(n.id)!,
    )) {
      const [keep, ...remove] = same;
      if (remove.length) folds.set(keep.id, { keep, elements: null, remove });
    }
  }

  const folders = grouped((await local.listFolders()).sort(oldest), (f) => f.name.trim())
    .filter((same) => same.length > 1)
    .map(([keep, ...remove]) => ({ keep, remove }));
  return { notes: [...folds.values()], folders };
}

/** Fold them. A note changed since it was looked at is left as it is. */
export async function fold(local: Local, { notes, folders }: Folds): Promise<void> {
  const real = new Set((await local.listFolders()).map((f) => f.id));
  for (const { keep, elements, remove } of notes) {
    // A loose note goes into the folder one of its copies was filed in. A note can still
    // name a folder deleted since, which counts as none.
    const folderId = [keep, ...remove].find((n) => n.folderId && real.has(n.folderId))?.folderId ?? null;
    if (elements || folderId !== keep.folderId) {
      const updatedAt = elements ? Math.max(keep.updatedAt, ...remove.map((n) => n.updatedAt)) + 1 : keep.updatedAt;
      if (!(await local.replaceNote({ ...keep, folderId, updatedAt }, elements ?? undefined, keep.updatedAt))) continue;
    }
    const now = new Map((await local.listNotes()).map((n) => [n.id, n.updatedAt]));
    for (const n of remove) if (now.get(n.id) === n.updatedAt) await local.deleteNote(n.id);
  }
  for (const { keep, remove } of folders) {
    const ids = new Set(remove.map((f) => f.id));
    for (const n of await local.listNotes()) {
      if (n.folderId && ids.has(n.folderId)) {
        await local.replaceNote({ ...n, folderId: keep.id }, undefined, n.updatedAt);
      }
    }
    for (const f of remove) await local.deleteFolder(f.id);
  }
}
