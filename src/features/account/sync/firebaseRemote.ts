import { collection, doc, onSnapshot, runTransaction, setDoc, type DocumentData } from 'firebase/firestore';
import { deleteObject, getBlob, getMetadata, ref, uploadBytes } from 'firebase/storage';
import { newId, type SceneElement } from '@/engine/types';
import type { Handwriting } from '@/lib/storage/handwriting';
import type { Services } from '../firebase';
import type { FolderDoc, HandwritingDoc, NoteDoc, NoteUpload, Remote } from './types';

/**
 * The account's copy in Firebase. Each person's things live under users/{uid}: details
 * in Firestore (small, so every device hears of changes at once), contents and pictures
 * in Storage (a note full of ink can be bigger than a Firestore document may be).
 */

/** Largest download accepted, so a damaged file can't fill the device. */
const MAX_BYTES = 200 * 1024 * 1024;

async function gzip(value: unknown): Promise<Blob> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream, { headers: { 'content-type': 'application/gzip' } }).blob();
}

async function gunzip<T>(blob: Blob): Promise<T> {
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as T;
}

export function firebaseRemote({ db, storage }: Services, uid: string): Remote {
  const notes = collection(db, 'users', uid, 'notes');
  const folders = collection(db, 'users', uid, 'folders');
  const hwDoc = doc(db, 'users', uid, 'meta', 'handwriting');
  const file = (path: string) => ref(storage, `users/${uid}/${path}`);
  const forget = (path: string | undefined) => (path ? deleteObject(file(path)).catch(() => undefined) : undefined);

  return {
    watch(onNotes, onFolders, onHandwriting, onError) {
      const offs = [
        onSnapshot(notes, (s) => onNotes(s.docs.map((d) => d.data() as NoteDoc)), onError),
        onSnapshot(folders, (s) => onFolders(s.docs.map((d) => d.data() as FolderDoc)), onError),
        onSnapshot(hwDoc, (s) => onHandwriting(s.exists() ? (s.data() as HandwritingDoc) : null), onError),
      ];
      return () => offs.forEach((off) => off());
    },

    async getContents(path) {
      return gunzip<SceneElement[]>(await getBlob(file(path), MAX_BYTES));
    },

    async putNote(upload: NoteUpload, contents, expect) {
      const rev = expect + 1;
      // The contents go first, under a name of their own; the details only point at them
      // once they are safely up.
      const path = contents ? `notes/${upload.id}/${rev}-${newId()}.json.gz` : undefined;
      if (path) await uploadBytes(file(path), await gzip(contents), { contentType: 'application/gzip' });
      const target = doc(notes, upload.id);
      let old: string | undefined;
      const written = await runTransaction(db, async (tx) => {
        const now = await tx.get(target);
        const current = now.exists() ? (now.data() as NoteDoc) : null;
        if ((current?.rev ?? 0) !== expect) return null;
        old = current?.data;
        const next: NoteDoc = { ...upload, rev, ...((path ?? old) ? { data: path ?? old } : {}) };
        tx.set(target, next as DocumentData);
        return next;
      });
      if (!written) await forget(path);
      else if (path && old && old !== path) await forget(old);
      return written;
    },

    async forgetNote(id) {
      const target = doc(notes, id);
      const old = await runTransaction(db, async (tx) => {
        const now = await tx.get(target);
        const current = now.exists() ? (now.data() as NoteDoc) : null;
        tx.set(target, { id, rev: (current?.rev ?? 0) + 1, gone: true });
        return current?.data;
      });
      await forget(old);
    },

    async putFolder(f) {
      await setDoc(doc(folders, f.id), f);
    },

    async hasAsset(id) {
      try {
        await getMetadata(file(`assets/${id}`));
        return true;
      } catch {
        return false;
      }
    },

    async putAsset(id, blob) {
      await uploadBytes(file(`assets/${id}`), blob, { contentType: blob.type || 'application/octet-stream' });
    },

    async getAsset(id) {
      try {
        return await getBlob(file(`assets/${id}`), MAX_BYTES);
      } catch {
        return null;
      }
    },

    async putHandwriting(h, key, updatedAt) {
      const path = `handwriting/${updatedAt}-${newId()}.json.gz`;
      await uploadBytes(file(path), await gzip(h), { contentType: 'application/gzip' });
      const before = await runTransaction(db, async (tx) => {
        const now = await tx.get(hwDoc);
        tx.set(hwDoc, { key, updatedAt, data: path } satisfies HandwritingDoc);
        return now.exists() ? (now.data() as HandwritingDoc).data : undefined;
      });
      await forget(before);
    },

    async getHandwriting(d) {
      try {
        return await gunzip<Handwriting>(await getBlob(file(d.data), MAX_BYTES));
      } catch {
        return null;
      }
    },
  };
}
