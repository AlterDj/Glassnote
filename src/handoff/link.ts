/**
 * The handoff between two devices. One shows a code and waits (the host); the other
 * scans or types it and joins. Either of them can be the one sending notes: the phone
 * can scan the laptop's code to send to it, or the laptop's to receive from it.
 *
 * They are introduced by PeerJS's free public service (it only passes connection details
 * along) and then talk directly over an encrypted WebRTC data channel. What travels is
 * sealed again with the key from the code, so only whoever holds the code can open it.
 */

import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import {
  agreedTimes,
  applyHandoff,
  clearMarks,
  describeHandoff,
  deviceName,
  packNotes,
  payloadBytes,
  payloadFrom,
  rememberAgreed,
} from './payload';
import { appAddress, codeOf, keyOf, meetingIdOf, newSecret, open, qrTextOf, seal, secretFromCode } from './seal';

export type Stage = 'preparing' | 'waiting' | 'connecting' | 'sending' | 'receiving' | 'saving' | 'done' | 'error';

export interface Status {
  stage: Stage;
  /** 0 to 1 while notes move. */
  progress?: number;
  /** For done and error: what happened, in a sentence. */
  message?: string;
  /**
   * An error because this device joined a code meant for something else, and what it
   * should do instead: send (the other device is waiting to receive), receive (it is
   * sending too), or join (the code is for a live board).
   */
  swap?: Mode;
}

/** What a device is doing with a code: sending notes, receiving them, or sharing a live board. */
export type Mode = 'send' | 'receive' | 'live';

/** Pieces of this size keep the data channel's buffers comfortable. */
const PIECE = 64 * 1024;
/** How long a code stays good on the device showing it. */
const WAIT_MS = 2 * 60_000;
/** How long the joining device tries to reach the other. */
const CONNECT_MS = 25_000;

type Message =
  /**
   * Said first by both: what each is doing, to catch two devices both receiving (or a
   * code meant for a live board). `sending` is for versions before `mode`.
   */
  | { t: 'hello'; sending: boolean; mode?: Mode }
  | { t: 'start'; n: number; size: number; from?: string }
  | { t: 'part'; i: number; b: ArrayBuffer | Uint8Array }
  | { t: 'end' }
  | { t: 'progress'; p: number }
  | { t: 'ok'; added: number; updated: number; kept: number; both: number }
  | { t: 'fail'; message: string };

/** What went wrong, in words, from PeerJS's error types. */
export function problem(err: unknown): string {
  const type = (err as { type?: string } | null)?.type;
  switch (type) {
    case 'peer-unavailable':
      return "Couldn't find the other device. Is Glassnote still showing the code there?";
    case 'browser-incompatible':
      return "This browser can't hand off notes.";
    case 'unavailable-id':
      return 'That code is already in use. Start again for a new one.';
    case 'network':
    case 'server-error':
    case 'socket-error':
    case 'socket-closed':
    case 'disconnected':
      return "Couldn't reach the other device. Check both are online, ideally on the same Wi-Fi.";
    default:
      return 'The handoff stopped. Try again.';
  }
}

export const loadPeer = async () => (await import('peerjs')).default;

const asBytes = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));

/** What one side of a handoff can do with the connection while it lasts. */
interface Ctx {
  status(s: Status): void;
  fail(message: string): void;
  /** Done: say so, and close the connection (after `linger` ms, so a last reply can leave). */
  finish(s: Status, linger?: number): void;
}

/** Works the connection once it exists; data handlers go on at once, sending waits for 'open'. */
type Handler = (conn: DataConnection, ctx: Ctx) => void;

/**
 * Bring two devices together under the code's meeting place, then hand the connection
 * to `prepare`'s handler. Returns a way to stop.
 */
function meet(
  secret: Uint8Array,
  how: 'host' | 'join',
  sending: boolean,
  onStatus: (s: Status) => void,
  prepare: () => Promise<Handler>,
): () => void {
  let peer: Peer | null = null;
  let finished = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    finished = true;
    clearTimeout(timer);
    peer?.destroy();
  };
  const fail = (message: string) => {
    if (finished) return;
    stop();
    onStatus({ stage: 'error', message });
  };
  const ctx: Ctx = {
    status: (s) => {
      if (!finished) onStatus(s);
    },
    fail,
    finish: (s, linger = 0) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      onStatus(s);
      const p = peer;
      if (linger) setTimeout(() => p?.destroy(), linger);
      else p?.destroy();
    },
  };

  void (async () => {
    try {
      const [handle, id] = await Promise.all([prepare(), meetingIdOf(secret)]);
      if (finished) return;
      const PeerClass = await loadPeer();
      if (finished) return;
      const expire = () => {
        clearTimeout(timer);
        timer = setTimeout(() => fail('The code expired. Start again for a new one.'), WAIT_MS);
      };
      /** Whether a device has joined this code (only one may). */
      let taken = false;
      const attach = (conn: DataConnection) => {
        conn.on('open', () => {
          clearTimeout(timer);
          conn.send({ t: 'hello', sending, mode: sending ? 'send' : 'receive' } satisfies Message);
        });
        conn.on('data', (raw) => {
          const msg = raw as Message;
          if (msg.t !== 'hello' || finished) return;
          const theirs: Mode = msg.mode ?? (msg.sending ? 'send' : 'receive');
          const live = theirs === 'live';
          if (!live && theirs !== (sending ? 'send' : 'receive')) return;
          if (how === 'host') {
            // The other device chose the same direction; it will switch and come back.
            conn.close();
            taken = false;
            ctx.status({ stage: 'waiting' });
            expire();
            return;
          }
          stop();
          onStatus({
            stage: 'error',
            swap: live ? 'live' : sending ? 'receive' : 'send',
            message: live
              ? 'That code is for a live board.'
              : sending
                ? 'The other device is sending too. Choose Receive on one of them.'
                : 'The other device is waiting to receive. Choose the notes to send it.',
          });
        });
        conn.on('error', (e) => fail(problem(e)));
        handle(conn, ctx);
      };
      if (how === 'host') {
        peer = new PeerClass(id, { debug: 0 });
        peer.on('open', () => ctx.status({ stage: 'waiting' }));
        peer.on('connection', (conn) => {
          if (taken) return void conn.close();
          taken = true;
          attach(conn);
        });
        expire();
      } else {
        ctx.status({ stage: 'connecting' });
        peer = new PeerClass({ debug: 0 });
        timer = setTimeout(() => fail(problem({ type: 'network' })), CONNECT_MS);
        peer.on('open', () => attach(peer!.connect(id, { reliable: true })));
      }
      peer.on('error', (e) => fail(problem(e)));
    } catch (err) {
      console.error('Handoff could not start', err);
      fail(sending ? "The notes couldn't be prepared for handing over." : problem(err));
    }
  })();

  return stop;
}

/** The sending side: pack and seal the notes, send them in pieces once connected. */
function sender(secret: Uint8Array, noteIds: string[], onStatus: (s: Status) => void): () => Promise<Handler> {
  return async () => {
    onStatus({ stage: 'preparing' });
    const [key, file] = await Promise.all([keyOf(secret), packNotes(noteIds)]);
    const sealed = await seal(key, payloadBytes(file));
    return (conn, ctx) => {
      conn.on('open', () => {
        ctx.status({ stage: 'sending', progress: 0 });
        const n = Math.max(1, Math.ceil(sealed.length / PIECE));
        conn.send({ t: 'start', n, size: sealed.length, from: deviceName() } satisfies Message);
        for (let i = 0; i < n; i++)
          conn.send({ t: 'part', i, b: sealed.slice(i * PIECE, (i + 1) * PIECE) } satisfies Message);
        conn.send({ t: 'end' } satisfies Message);
      });
      conn.on('data', (raw) => {
        const msg = raw as Message;
        if (msg.t === 'progress') ctx.status({ stage: 'sending', progress: msg.p });
        else if (msg.t === 'fail') ctx.fail(msg.message);
        else if (msg.t === 'ok') {
          // Both devices now hold the same notes, so marks of earlier changes are done with.
          void Promise.all([
            rememberAgreed(Object.fromEntries(file.notes.map((nt) => [nt.meta.id, nt.meta.updatedAt]))),
            clearMarks(noteIds),
          ]).then(() => ctx.finish({ stage: 'done', message: `Handed over: ${describeHandoff(msg)}` }));
        }
      });
    };
  };
}

/** The receiving side: gather the pieces, open them whole, then save. */
function receiver(secret: Uint8Array): () => Promise<Handler> {
  return async () => {
    const key = await keyOf(secret);
    return (conn, ctx) => {
      let parts: (Uint8Array | undefined)[] = [];
      let got = 0;
      let size = 0;
      let from: string | undefined;
      conn.on('data', (raw) => {
        const msg = raw as Message;
        if (msg.t === 'start') {
          parts = new Array(msg.n);
          size = msg.size;
          from = msg.from;
          ctx.status({ stage: 'receiving', progress: 0 });
        } else if (msg.t === 'part') {
          if (!parts[msg.i]) got++;
          parts[msg.i] = asBytes(msg.b);
          const p = got / Math.max(1, parts.length);
          ctx.status({ stage: 'receiving', progress: p });
          if (got % 8 === 0) conn.send({ t: 'progress', p } satisfies Message);
        } else if (msg.t === 'end') {
          void (async () => {
            try {
              if (parts.some((x) => !x)) throw new Error('missing pieces');
              const all = new Uint8Array(size);
              let at = 0;
              for (const part of parts as Uint8Array[]) {
                all.set(part, at);
                at += part.length;
              }
              ctx.status({ stage: 'saving' });
              // Opened and read in full before anything is saved: a handoff lands whole or not at all.
              const file = payloadFrom(await open(key, all));
              const result = await applyHandoff(file, await agreedTimes(), deviceName(), from);
              await rememberAgreed(result.agreed);
              const { added, updated, kept, both } = result;
              conn.send({ t: 'ok', added, updated, kept, both } satisfies Message);
              // A moment for the reply to leave before the connection closes.
              ctx.finish({ stage: 'done', message: describeHandoff(result) }, 800);
            } catch (err) {
              console.error('Handoff could not be opened', err);
              conn.send({
                t: 'fail',
                message: "The other device couldn't open the notes. Try again.",
              } satisfies Message);
              setTimeout(() => ctx.fail("The notes couldn't be opened. Try again."), 300);
            }
          })();
        }
      });
    };
  };
}

export interface Showing {
  /** The code in letters, to type. */
  code: string;
  /** What the QR code carries: a link that opens Glassnote on the other device. */
  qrText: string;
  cancel(): void;
}

const BAD_CODE = "That isn't a Glassnote handoff code. Check it and try again.";

/** Hand notes over by showing a code; the other device scans it to receive them. */
export function startSending(noteIds: string[], onStatus: (s: Status) => void): Showing {
  const secret = newSecret();
  const cancel = meet(secret, 'host', true, onStatus, sender(secret, noteIds, onStatus));
  return { code: codeOf(secret), qrText: qrTextOf(secret, appAddress(), 'receive'), cancel };
}

/** Receive by showing a code; the other device scans it, picks notes and sends them here. */
export function startShowingToReceive(onStatus: (s: Status) => void): Showing {
  const secret = newSecret();
  const cancel = meet(secret, 'host', false, onStatus, receiver(secret));
  return { code: codeOf(secret), qrText: qrTextOf(secret, appAddress(), 'send'), cancel };
}

/** Receive with a code the other device is showing (typed or scanned). */
export function startReceiving(code: string, onStatus: (s: Status) => void): { cancel(): void } {
  const secret = secretFromCode(code);
  if (!secret) {
    onStatus({ stage: 'error', message: BAD_CODE });
    return { cancel() {} };
  }
  onStatus({ stage: 'connecting' });
  return { cancel: meet(secret, 'join', false, onStatus, receiver(secret)) };
}

/** Send notes to the device showing this code (it chose Receive). */
export function startSendingTo(code: string, noteIds: string[], onStatus: (s: Status) => void): { cancel(): void } {
  const secret = secretFromCode(code);
  if (!secret) {
    onStatus({ stage: 'error', message: BAD_CODE });
    return { cancel() {} };
  }
  return { cancel: meet(secret, 'join', true, onStatus, sender(secret, noteIds, onStatus)) };
}
