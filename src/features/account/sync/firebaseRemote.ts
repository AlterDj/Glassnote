import {
  collection,
  disableNetwork,
  doc,
  enableNetwork,
  onSnapshot,
  runTransaction,
  type DocumentData,
} from 'firebase/firestore';
import { newId, type SceneElement } from '@/engine/types';
import type { Handwriting } from '@/lib/storage/handwriting';
import type { Services } from '../firebase';
import { blobStore } from './blobs';
import { within } from './timing';
import type { FolderDoc, HandwritingDoc, NoteDoc, NoteUpload, Remote } from './types';

/**
 * The account's copy in Firebase, all in Firestore so it runs on the free plan. Each
 * person's things live under users/{uid}: details as small documents (so every device
 * hears of changes at once), and contents, pictures and handwriting as files cut into
 * parts (see blobs.ts), since a note full of ink can be bigger than a document may be.
 */

/** The longest to wait for one small write, its retries included. */
const WRITE_MS = 90_000;

async function gzip(value: unknown): Promise<Blob> {
  const stream = new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream, { headers: { 'content-type': 'application/gzip' } }).blob();
}

async function gunzip<T>(blob: Blob): Promise<T> {
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text()) as T;
}

export function firebaseRemote({ db }: Services, uid: string): Remote {
  const notes = collection(db, 'users', uid, 'notes');
  const folders = collection(db, 'users', uid, 'folders');
  const hwDoc = doc(db, 'users', uid, 'meta', 'handwriting');
  const files = blobStore(db, uid);
  const forget = (id: string | undefined) => (id ? files.remove(id).catch(() => undefined) : undefined);
  /** A file that should be there; missing, it is reported rather than read as nothing. */
  const must = async (id: string) => {
    const blob = await files.get(id);
    if (!blob) throw new Error(`Missing from the account: ${id}`);
    return blob;
  };

  return {
    watch(onNotes, onFolders, onHandwriting, onError) {
      // With no connection Firestore answers from its own empty cache, which would read as
      // an empty account: only what the account itself says counts.
      const all = { includeMetadataChanges: true };
      const offs = [
        onSnapshot(
          notes,
          all,
          (s) => !s.metadata.fromCache && onNotes(s.docs.map((d) => d.data() as NoteDoc)),
          onError,
        ),
        onSnapshot(
          folders,
          all,
          (s) => !s.metadata.fromCache && onFolders(s.docs.map((d) => d.data() as FolderDoc)),
          onError,
        ),
        onSnapshot(
          hwDoc,
          all,
          (s) => !s.metadata.fromCache && onHandwriting(s.exists() ? (s.data() as HandwritingDoc) : null),
          onError,
        ),
      ];
      return () => offs.forEach((off) => off());
    },

    async wake() {
      await disableNetwork(db);
      await enableNetwork(db);
    },

    async getContents(path) {
      return gunzip<SceneElement[]>(await must(path));
    },

    async putNote(upload: NoteUpload, contents, expect) {
      const rev = expect + 1;
      // The contents go first, under a name of their own; the details only point at them
      // once they are safely up.
      const path = contents ? `note-${upload.id}-${rev}-${newId()}` : undefined;
      if (path) await files.put(path, await gzip(contents));
      const target = doc(notes, upload.id);
      let old: string | undefined;
      const written = await within(
        WRITE_MS,
        upload.id,
        runTransaction(db, async (tx) => {
          const now = await tx.get(target);
          const current = now.exists() ? (now.data() as NoteDoc) : null;
          if ((current?.rev ?? 0) !== expect) return null;
          old = current?.data;
          const next: NoteDoc = { ...upload, rev, ...((path ?? old) ? { data: path ?? old } : {}) };
          tx.set(target, next as DocumentData);
          return next;
        }),
      );
      if (!written) await forget(path);
      else if (path && old && old !== path) await forget(old);
      return written;
    },

    async forgetNote(id) {
      const target = doc(notes, id);
      const { rev, old } = await within(
        WRITE_MS,
        id,
        runTransaction(db, async (tx) => {
          const now = await tx.get(target);
          const current = now.exists() ? (now.data() as NoteDoc) : null;
          const rev = (current?.rev ?? 0) + 1;
          tx.set(target, { id, rev, gone: true });
          return { rev, old: current?.data };
        }),
      );
      await forget(old);
      return rev;
    },

    async putFolder(f) {
      await within(
        WRITE_MS,
        f.id,
        runTransaction(db, async (tx) => void tx.set(doc(folders, f.id), f)),
      );
    },

    hasAsset: (id) => files.has(`asset-${id}`),

    putAsset: (id, blob) => files.put(`asset-${id}`, blob),

    getAsset: (id) => files.get(`asset-${id}`),

    async putHandwriting(h, key, updatedAt) {
      const path = `handwriting-${updatedAt}-${newId()}`;
      await files.put(path, await gzip(h));
      const before = await within(
        WRITE_MS,
        'handwriting',
        runTransaction(db, async (tx) => {
          const now = await tx.get(hwDoc);
          tx.set(hwDoc, { key, updatedAt, data: path } satisfies HandwritingDoc);
          return now.exists() ? (now.data() as HandwritingDoc).data : undefined;
        }),
      );
      await forget(before);
    },

    async getHandwriting(d) {
      try {
        return await gunzip<Handwriting>(await must(d.data));
      } catch {
        return null;
      }
    },
  };
}
