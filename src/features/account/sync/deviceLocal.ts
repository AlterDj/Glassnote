import {
  deleteFolder,
  deleteNote,
  dropThumb,
  getAsset,
  getPref,
  listAllNotes,
  listFolders,
  loadElements,
  onStorageChange,
  putAsset,
  putFolder,
  saveNote,
  setPref,
} from '@/lib/storage/db';
import { loadHandwriting, saveHandwriting } from '@/lib/storage/handwriting';
import { emptyState, type Local, type SyncState } from './types';

/** This device's own storage, as the syncer sees it, with what was last synced for one account. */
export function deviceLocal(uid: string): Local {
  const stateKey = `sync:${uid}`;
  return {
    listNotes: listAllNotes,
    elements: loadElements,
    async saveNote(meta, elements) {
      await saveNote(meta, elements);
      // Its library picture is redrawn from the new contents.
      if (elements) await dropThumb(meta.id);
    },
    deleteNote,
    listFolders,
    putFolder,
    deleteFolder,
    getAsset,
    putAsset,
    handwriting: loadHandwriting,
    setHandwriting: saveHandwriting,
    state: async () => (await getPref<SyncState>(stateKey)) ?? emptyState(),
    setState: (s) => setPref(stateKey, s),
    onChange: (fn) => onStorageChange(fn),
  };
}
