/** Messages between devices, sealed with the invite's key and kept in order. */

import type { DataConnection } from 'peerjs';
import { open, seal } from '@/features/handoff';
import { getAsset } from '@/lib/storage/db';
import type { Msg } from './types';

export const enc = new TextEncoder();
export const dec = new TextDecoder();

export function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A picture as a message. */
export async function assetMsg(id: string): Promise<Msg | null> {
  const blob = await getAsset(id);
  if (!blob) return null;
  return { t: 'asset', id, type: blob.type, data: toBase64(new Uint8Array(await blob.arrayBuffer())) };
}

/** Said first, unsealed, so a device that came to hand off notes knows this is a live board. */
export const HELLO = { t: 'hello', sending: false, mode: 'live' } as const;

/**
 * One connection, every message sealed with the invite's key, in order both ways
 * (sealing and opening take a moment, and must not reorder messages).
 */
export class Line {
  private out: Promise<void> = Promise.resolve();
  private in: Promise<void> = Promise.resolve();
  closed = false;

  constructor(
    readonly conn: DataConnection,
    private key: CryptoKey,
    onMsg: (m: Msg) => void,
    onPlain: (m: { t?: string; mode?: string }) => void,
    onClose: () => void,
  ) {
    conn.on('data', (raw) => {
      if (raw instanceof ArrayBuffer || raw instanceof Uint8Array) {
        const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
        this.in = this.in
          .then(() => open(this.key, bytes))
          .then((b) => onMsg(JSON.parse(dec.decode(b)) as Msg))
          .catch((err) => console.warn('A live message could not be read', err));
      } else if (raw && typeof raw === 'object') {
        onPlain(raw as { t?: string; mode?: string });
      }
    });
    const close = () => {
      if (this.closed) return;
      this.closed = true;
      onClose();
    };
    conn.on('close', close);
    conn.on('error', close);
  }

  send(m: Msg): void {
    if (this.closed) return;
    this.out = this.out
      .then(() => seal(this.key, enc.encode(JSON.stringify(m))))
      .then((b) => {
        if (this.conn.open) this.conn.send(b);
      })
      .catch((err) => console.warn('A live message could not be sent', err));
  }

  /** Once everything sent so far has left. */
  drain(): Promise<void> {
    return this.out;
  }

  close(): void {
    this.closed = true;
    // Only once the last message (an "end", say) has left, and a moment more for it to land.
    void this.out.then(() => setTimeout(() => this.conn.close(), 400));
  }
}
