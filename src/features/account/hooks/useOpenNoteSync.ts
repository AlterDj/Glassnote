import { useEffect } from 'react';
import type { Engine } from '@/engine/engine';
import { diff } from '@/engine/sync';
import type { Unsaved } from '@/lib/storage/autosave';
import type { NoteMeta } from '@/lib/storage/db';
import { syncOpenNote } from '../session';
import { stable } from '../sync/stable';

interface OpenNoteSaving {
  /** Take on the note's new details as already saved; `unsaved` when writing here was waiting. */
  adopt(meta: NoteMeta, unsaved: Unsaved): void;
  paperNow(): NoteMeta['paper'];
  /** What changed here and is not saved yet. */
  unsavedNow(): Unsaved;
}

/**
 * The note open in the editor follows changes made to it on another device, in place,
 * as on a live board: what is written here and not yet saved stays, and is saved next.
 */
export function useOpenNoteSync(
  engine: Engine | null,
  noteId: string,
  { adopt, paperNow, unsavedNow }: OpenNoteSaving,
  temporary: boolean,
) {
  useEffect(() => {
    if (!engine || temporary) return;
    return syncOpenNote({
      id: noteId,
      apply(meta, elements, before) {
        // Asked first: putting the change in marks the note as changed too.
        const unsaved = unsavedNow();
        const change = diff(before ?? [], (before && elements) ?? [], paperNow(), meta.paper);
        if (change) {
          // Loaded copies are new objects: only what really differs is put in.
          const was = new Map((before ?? []).map((el) => [el.id, stable(el)]));
          change.upserts = change.upserts.filter((u) => was.get(u.el.id) !== stable(u.el));
          if (stable(meta.paper) === stable(paperNow())) delete change.paper;
          if (change.upserts.length || change.removes.length || change.order || change.paper) {
            engine.applyRemote(change);
          }
        }
        adopt(meta, unsaved);
      },
    });
  }, [engine, noteId, adopt, paperNow, unsavedNow, temporary]);
}
