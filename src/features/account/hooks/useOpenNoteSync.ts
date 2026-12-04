import { useEffect } from 'react';
import type { Engine } from '@/engine/engine';
import { diff } from '@/engine/sync';
import type { NoteMeta } from '@/lib/storage/db';
import { syncOpenNote } from '../session';
import { stable } from '../sync/syncer';

/**
 * The note open in the editor follows changes made to it on another device, in place,
 * as on a live board: what is written here and not yet saved stays. `adopt` takes on the
 * note's new details (its title, its paper) as already saved.
 */
export function useOpenNoteSync(
  engine: Engine | null,
  noteId: string,
  adopt: (meta: NoteMeta) => void,
  paperNow: () => NoteMeta['paper'],
  temporary: boolean,
) {
  useEffect(() => {
    if (!engine || temporary) return;
    return syncOpenNote({
      id: noteId,
      apply(meta, elements, before) {
        if (elements && before) {
          const change = diff(before, elements, paperNow(), meta.paper);
          if (change) {
            // Loaded copies are new objects: only what really differs is put in.
            const was = new Map(before.map((el) => [el.id, stable(el)]));
            change.upserts = change.upserts.filter((u) => was.get(u.el.id) !== stable(u.el));
            if (stable(change.paper) === stable(paperNow())) delete change.paper;
            if (change.upserts.length || change.removes.length || change.order || change.paper) {
              engine.applyRemote(change);
            }
          }
        }
        adopt(meta);
      },
    });
  }, [engine, noteId, adopt, paperNow, temporary]);
}
