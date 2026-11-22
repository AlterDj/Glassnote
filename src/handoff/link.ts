/**
 * The handoff between two devices: one sends, the other receives. They are introduced
 * by PeerJS's free public service (it only passes connection details along) and then
 * talk directly over an encrypted WebRTC data channel. What travels is sealed again
 * with the key from the code, so it can only be opened by whoever holds the code.
 */

import type Peer from 'peerjs';
import { agreedTimes, applyHandoff, describeHandoff, packNotes, payloadBytes, payloadFrom, rememberAgreed } from './payload';
import { codeOf, keyOf, meetingIdOf, newSecret, open, qrTextOf, seal, secretFromCode } from './seal';

export type Stage = 'preparing' | 'waiting' | 'connecting' | 'sending' | 'receiving' | 'saving' | 'done' | 'error';

export interface Status {
  stage: Stage;
  /** 0 to 1 while notes move. */
  progress?: number;
  /** For done and error: what happened, in a sentence. */
  message?: string;
}

/** Pieces of this size keep the data channel's buffers comfortable. */
const PIECE = 64 * 1024;
/** How long a code stays good on the sending device. */
const WAIT_MS = 2 * 60_000;
/** How long the receiving device tries to reach the sender. */
const CONNECT_MS = 25_000;

type Message =
  | { t: 'start'; n: number; size: number }
  | { t: 'part'; i: number; b: ArrayBuffer | Uint8Array }
  | { t: 'end' }
  | { t: 'progress'; p: number }
  | { t: 'ok'; added: number; updated: number; kept: number; both: number }
  | { t: 'fail'; message: string };

/** What went wrong, in words, from PeerJS's error types. */
function problem(err: unknown): string {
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

const loadPeer = async () => (await import('peerjs')).default;

const asBytes = (b: ArrayBuffer | Uint8Array) => (b instanceof Uint8Array ? b : new Uint8Array(b));

export interface Sending {
  code: string;
  qrText: string;
  cancel(): void;
}

/** Start handing notes over: returns the code to show; status follows as it goes. */
export function startSending(noteIds: string[], onStatus: (s: Status) => void): Sending {
  const secret = newSecret();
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

  void (async () => {
    try {
      onStatus({ stage: 'preparing' });
      const [key, id, file] = await Promise.all([keyOf(secret), meetingIdOf(secret), packNotes(noteIds)]);
      const sealed = await seal(key, payloadBytes(file));
      if (finished) return;
      const PeerClass = await loadPeer();
      if (finished) return;
      peer = new PeerClass(id, { debug: 0 });
      peer.on('open', () => onStatus({ stage: 'waiting' }));
      peer.on('error', (e) => fail(problem(e)));
      peer.on('connection', (conn) => {
        conn.on('open', () => {
          clearTimeout(timer);
          onStatus({ stage: 'sending', progress: 0 });
          const n = Math.max(1, Math.ceil(sealed.length / PIECE));
          conn.send({ t: 'start', n, size: sealed.length } satisfies Message);
          for (let i = 0; i < n; i++) conn.send({ t: 'part', i, b: sealed.slice(i * PIECE, (i + 1) * PIECE) } satisfies Message);
          conn.send({ t: 'end' } satisfies Message);
        });
        conn.on('data', (raw) => {
          const msg = raw as Message;
          if (msg.t === 'progress') onStatus({ stage: 'sending', progress: msg.p });
          else if (msg.t === 'fail') fail(msg.message);
          else if (msg.t === 'ok') {
            void rememberAgreed(Object.fromEntries(file.notes.map((nt) => [nt.meta.id, nt.meta.updatedAt]))).then(() => {
              if (finished) return;
              stop();
              onStatus({ stage: 'done', message: `Handed over: ${describeHandoff(msg)}` });
            });
          }
        });
        conn.on('error', (e) => fail(problem(e)));
      });
      timer = setTimeout(() => fail('The code expired. Start again for a new one.'), WAIT_MS);
    } catch (err) {
      console.error('Handoff could not start', err);
      fail("The notes couldn't be prepared for handing over.");
    }
  })();

  return { code: codeOf(secret), qrText: qrTextOf(secret), cancel: stop };
}

/** Receive notes with a code (typed or scanned); status follows as it goes. */
export function startReceiving(code: string, onStatus: (s: Status) => void): { cancel(): void } {
  const secret = secretFromCode(code);
  if (!secret) {
    onStatus({ stage: 'error', message: "That isn't a Glassnote handoff code. Check it and try again." });
    return { cancel() {} };
  }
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

  void (async () => {
    try {
      onStatus({ stage: 'connecting' });
      const [key, id] = await Promise.all([keyOf(secret), meetingIdOf(secret)]);
      const PeerClass = await loadPeer();
      if (finished) return;
      peer = new PeerClass({ debug: 0 });
      peer.on('error', (e) => fail(problem(e)));
      timer = setTimeout(() => fail(problem({ type: 'network' })), CONNECT_MS);
      peer.on('open', () => {
        const conn = peer!.connect(id, { reliable: true });
        let parts: (Uint8Array | undefined)[] = [];
        let got = 0;
        let size = 0;
        conn.on('error', (e) => fail(problem(e)));
        conn.on('data', (raw) => {
          const msg = raw as Message;
          if (msg.t === 'start') {
            clearTimeout(timer);
            parts = new Array(msg.n);
            size = msg.size;
            onStatus({ stage: 'receiving', progress: 0 });
          } else if (msg.t === 'part') {
            if (!parts[msg.i]) got++;
            parts[msg.i] = asBytes(msg.b);
            const p = got / Math.max(1, parts.length);
            onStatus({ stage: 'receiving', progress: p });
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
                onStatus({ stage: 'saving' });
                // Opened and read in full before anything is saved: a handoff lands whole or not at all.
                const file = payloadFrom(await open(key, all));
                const result = await applyHandoff(file, await agreedTimes());
                await rememberAgreed(result.agreed);
                const { added, updated, kept, both } = result;
                conn.send({ t: 'ok', added, updated, kept, both } satisfies Message);
                // A moment for the reply to leave before the connection closes.
                setTimeout(stop, 800);
                finished = true;
                onStatus({ stage: 'done', message: describeHandoff(result) });
              } catch (err) {
                console.error('Handoff could not be opened', err);
                conn.send({ t: 'fail', message: "The other device couldn't open the notes. Try again." } satisfies Message);
                setTimeout(() => fail("The notes couldn't be opened. Try again."), 300);
              }
            })();
          }
        });
      });
    } catch (err) {
      console.error('Handoff could not start', err);
      fail(problem(err));
    }
  })();

  return { cancel: stop };
}
