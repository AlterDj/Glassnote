import { Bytes, doc, getDocFromServer, runTransaction, type Firestore } from 'firebase/firestore';
import { eachOf, within } from './timing';

/**
 * Files kept in Firestore itself, for Firebase's free plan, which has no Storage. A
 * Firestore document holds at most 1 MiB, so a file is cut into parts, each a document of
 * its own under its header: users/{uid}/blobs/{id} and users/{uid}/blobs/{id}/parts/{i}.
 * The header is written last, so a file is only there once all of it is.
 *
 * Firestore gives up on a request that takes 15 to 20 seconds. Parts are small and go one
 * per request, so each gets through on a slow connection too. They are written as
 * transactions: an ordinary write that can't get through waits in line and is tried again
 * for ever, holding up every write after it, where a transaction fails and says so.
 */

/** Bytes per part: a few seconds each on a slow connection. */
export const PART_BYTES = 256 * 1024;
const AT_ONCE = 2;
/** The longest to wait for one part, its retries included. */
const PART_MS = 90_000;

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
  const part = (id: string, i: number) => doc(db, 'users', uid, 'blobs', id, 'parts', String(i));
  const read = async (id: string) => {
    const h = await within(PART_MS, id, getDocFromServer(header(id)));
    return h.exists() ? (h.data() as BlobHeader) : null;
  };

  return {
    async put(id: string, blob: Blob): Promise<void> {
      const pieces = split(new Uint8Array(await blob.arrayBuffer()));
      await eachOf(pieces, AT_ONCE, (p, i) =>
        within(
          PART_MS,
          `${id}/${i}`,
          runTransaction(db, async (tx) => void tx.set(part(id, i), { b: Bytes.fromUint8Array(p) })),
        ),
      );
      const h: BlobHeader = { size: blob.size, parts: pieces.length, type: blob.type || 'application/octet-stream' };
      await within(
        PART_MS,
        id,
        runTransaction(db, async (tx) => void tx.set(header(id), h)),
      );
    },

    async get(id: string): Promise<Blob | null> {
      const h = await read(id);
      if (!h) return null;
      const pieces: (Uint8Array | undefined)[] = [];
      await eachOf(Array.from({ length: h.parts }), AT_ONCE * 2, async (_, i) => {
        const d = await within(PART_MS, `${id}/${i}`, getDocFromServer(part(id, i)));
        pieces[i] = d.exists() ? (d.data().b as Bytes).toUint8Array() : undefined;
      });
      // A part missing means the file is damaged: better none than a broken one.
      if (pieces.length !== h.parts || pieces.some((p) => !p)) return null;
      return new Blob([join(pieces as Uint8Array[]) as BlobPart], { type: h.type });
    },

    async has(id: string): Promise<boolean> {
      return (await read(id)) !== null;
    },

    /** Remove a file, its header and parts together, so nothing reads it half gone. */
    async remove(id: string): Promise<void> {
      const h = await read(id);
      if (!h) return;
      for (let i = h.parts; i > 0; i -= 400) {
        const from = Math.max(0, i - 400);
        await within(
          PART_MS,
          id,
          runTransaction(db, async (tx) => {
            tx.delete(header(id));
            for (let k = from; k < i; k++) tx.delete(part(id, k));
          }),
        );
      }
    },
  };
}
