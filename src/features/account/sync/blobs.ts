import { Bytes, collection, deleteDoc, doc, getDoc, getDocs, writeBatch, type Firestore } from 'firebase/firestore';

/**
 * Files kept in Firestore itself, for Firebase's free plan, which has no Storage. A
 * Firestore document holds at most 1 MiB, so a file is cut into parts, each a document of
 * its own under its header: users/{uid}/blobs/{id} and users/{uid}/blobs/{id}/parts/{i}.
 * The header is written last, so a file is only there once all of it is.
 */

/** Bytes per part: well under the 1 MiB a document may hold, with room for its name. */
export const PART_BYTES = 700 * 1024;
/** Parts per write: a write may carry at most 10 MiB. */
const PARTS_PER_WRITE = 8;

export interface BlobHeader {
  size: number;
  parts: number;
  type: string;
}

/** Cut bytes into parts of at most `size`. Empty bytes are one empty part. */
export function split(bytes: Uint8Array, size = PART_BYTES): Uint8Array[] {
  if (bytes.length === 0) return [new Uint8Array(0)];
  const out: Uint8Array[] = [];
  for (let i = 0; i < bytes.length; i += size) out.push(bytes.subarray(i, Math.min(i + size, bytes.length)));
  return out;
}

/** Put parts back together. */
export function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function blobStore(db: Firestore, uid: string) {
  const header = (id: string) => doc(db, 'users', uid, 'blobs', id);
  const parts = (id: string) => collection(db, 'users', uid, 'blobs', id, 'parts');

  return {
    async put(id: string, blob: Blob): Promise<void> {
      const pieces = split(new Uint8Array(await blob.arrayBuffer()));
      for (let i = 0; i < pieces.length; i += PARTS_PER_WRITE) {
        const batch = writeBatch(db);
        pieces.slice(i, i + PARTS_PER_WRITE).forEach((p, k) => {
          batch.set(doc(parts(id), String(i + k)), { b: Bytes.fromUint8Array(p) });
        });
        await batch.commit();
      }
      const h: BlobHeader = { size: blob.size, parts: pieces.length, type: blob.type || 'application/octet-stream' };
      await writeBatch(db).set(header(id), h).commit();
    },

    async get(id: string): Promise<Blob | null> {
      const h = await getDoc(header(id));
      if (!h.exists()) return null;
      const { parts: count, type } = h.data() as BlobHeader;
      const snap = await getDocs(parts(id));
      const byIndex = new Map(snap.docs.map((d) => [Number(d.id), (d.data().b as Bytes).toUint8Array()]));
      const pieces: Uint8Array[] = [];
      for (let i = 0; i < count; i++) {
        const p = byIndex.get(i);
        // A part missing means the file is damaged: better none than a broken one.
        if (!p) return null;
        pieces.push(p);
      }
      return new Blob([join(pieces) as BlobPart], { type });
    },

    async has(id: string): Promise<boolean> {
      return (await getDoc(header(id))).exists();
    },

    /** Remove a file: its header first, so nothing reads it half gone. */
    async remove(id: string): Promise<void> {
      await deleteDoc(header(id));
      const snap = await getDocs(parts(id));
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        for (const d of snap.docs.slice(i, i + 400)) batch.delete(d.ref);
        await batch.commit();
      }
    },
  };
}
