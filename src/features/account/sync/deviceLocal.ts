import { useHandwriting } from '@/features/handwriting';
import {
  deleteFolder,
  deleteNote,
  dropPrefs,
  dropThumb,
  getAsset,
  getPref,
  listAllNotes,
  listFolders,
  loadElements,
  onStorageChange,
  putAsset,
  putFolder,
  replaceNote,
  setPref,
} from '@/lib/storage/db';
import { HANDWRITING_KEY, loadHandwriting, saveHandwriting } from '@/lib/storage/handwriting';
import { emptyState, type Local, type NotePrints, type SyncState } from './types';

/** What was last synced for an account, and its notes' fingerprints. */
export const stateKey = (uid: string) => `sync:${uid}`;
export const printsPrefix = (uid: string) => `sync-prints:${uid}:`;

/** One window at a time, where the browser can tell them apart. */
export function alone<T>(work: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request('glassnote-sync', work) as Promise<T>) : work();
}

/** This device's own storage, as the syncer sees it, with what was last synced for one account. */
export function deviceLocal(uid: string): Local {
  const printsKey = (id: string) => printsPrefix(uid) + id;
  return {
    listNotes: listAllNotes,
    elements: loadElements,
    async replaceNote(meta, elements, was) {
      const done = await replaceNote(meta, elements, was);
      // Its library picture is redrawn from the new contents.
      if (done && elements) await dropThumb(meta.id);
      return done;
    },
    deleteNote,
    listFolders,
    putFolder,
    deleteFolder,
    getAsset,
    putAsset,
    handwriting: loadHandwriting,
    async setHandwriting(h) {
      await saveHandwriting(h);
      // The letters in use follow at once.
      await useHandwriting.getState().load();
    },
    state: async () => (await getPref<SyncState>(stateKey(uid))) ?? emptyState(),
    setState: (s) => setPref(stateKey(uid), s),
    prints: (id) => getPref<NotePrints>(printsKey(id)),
    setPrints: (id, p) => (p ? setPref(printsKey(id), p) : dropPrefs([printsKey(id)])),
    alone,
    // Of the preferences only the handwriting syncs; the others are syncing's own notes.
    onChange: (fn) => onStorageChange((what, key) => (what !== 'prefs' || key === HANDWRITING_KEY) && fn()),
  };
}
