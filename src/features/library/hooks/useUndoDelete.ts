import { useEffect, useRef, useState } from 'react';
import { deleteNote, restoreNote, trashNote, type NoteMeta } from '@/lib/storage/db';

/** How long a deleted note can be brought back. */
const UNDO_MS = 6000;

/**
 * Deleting a note with a moment to undo it: the note goes to the trash, and is removed for
 * good after a few seconds unless brought back. Only the latest deletion can be undone.
 */
export function useUndoDelete(refresh: () => Promise<unknown>) {
  const [deleted, setDeleted] = useState<NoteMeta | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const remove = async (note: NoteMeta) => {
    clearTimeout(timer.current);
    // Only the latest deletion can be undone; an earlier one is now final.
    if (deleted) void deleteNote(deleted.id);
    await trashNote(note.id);
    await refresh();
    setDeleted(note);
    timer.current = setTimeout(() => {
      void deleteNote(note.id);
      setDeleted(null);
    }, UNDO_MS);
  };

  const undo = async () => {
    if (!deleted) return;
    clearTimeout(timer.current);
    await restoreNote(deleted.id);
    setDeleted(null);
    await refresh();
  };

  return { deleted, remove, undo };
}
