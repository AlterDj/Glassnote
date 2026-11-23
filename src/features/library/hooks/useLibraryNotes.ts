import { useCallback, useEffect, useRef, useState } from 'react';
import { changeMarks, type ChangeMarks } from '@/features/handoff';
import { listFolders, listNotes, listThumbs, type Folder, type NoteMeta } from '@/lib/storage/db';
import { backfillThumb } from '@/lib/thumbs';

/**
 * The notes and folders in the library, a picture for each note, and which notes were
 * changed on another device. `refresh` reads them again; `refreshPictures` also redraws
 * every picture (after notes arrive and may have changed).
 */
export function useLibraryNotes() {
  const [notes, setNotes] = useState<NoteMeta[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  /** Notes changed on another device, with marks not yet looked at. */
  const [changed, setChanged] = useState<Record<string, ChangeMarks>>({});
  const urls = useRef(new Map<string, string>());
  const alive = useRef(true);

  /** Show a picture for every listed note that has none on screen yet. */
  const syncThumbs = useCallback(async (list: NoteMeta[]) => {
    const missing = list.filter((n) => !urls.current.has(n.id));
    if (missing.length === 0) return;
    const stored = await listThumbs();
    for (const n of missing) {
      // Notes written before the library existed have no picture stored; draw one now.
      const blob = stored.get(n.id) ?? (await backfillThumb(n.id));
      if (!alive.current) return;
      if (!blob || urls.current.has(n.id)) continue;
      const url = URL.createObjectURL(blob);
      urls.current.set(n.id, url);
      setThumbs((t) => ({ ...t, [n.id]: url }));
    }
  }, []);

  const refresh = useCallback(async () => {
    const [n, f, c] = await Promise.all([listNotes(), listFolders(), changeMarks().catch(() => ({}))]);
    if (!alive.current) return n;
    setNotes(n);
    setFolders(f);
    setChanged(c);
    void syncThumbs(n).catch((err) => console.error('Could not draw the thumbnails', err));
    return n;
  }, [syncThumbs]);

  useEffect(() => {
    alive.current = true;
    void refresh().catch((err) => console.error('Could not read the library', err));
    const held = urls.current;
    return () => {
      alive.current = false;
      for (const url of held.values()) URL.revokeObjectURL(url);
      held.clear();
    };
  }, [refresh]);

  /** After notes arrive: updated notes need new pictures, so every thumbnail is fetched again. */
  const refreshPictures = async () => {
    for (const url of urls.current.values()) URL.revokeObjectURL(url);
    urls.current.clear();
    setThumbs({});
    await refresh();
  };

  return { notes, folders, thumbs, changed, refresh, refreshPictures };
}
