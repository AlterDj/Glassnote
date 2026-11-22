/**
 * A live board: the device that has the board open hosts it, and the people it invites
 * join from their own devices. Everything goes through the host, which keeps the one
 * true order of changes and sends each change on to everyone, its author included, so
 * every device ends up the same.
 *
 * Devices are introduced by PeerJS's free public service and then talk directly. Every
 * message is sealed with the key from the invite's code, so the service in between, or
 * anyone without the code, cannot read the board.
 */

import type Peer from 'peerjs';
import type { DataConnection } from 'peerjs';
import { create } from 'zustand';
import type { Engine } from '@/engine/engine';
import { newId, type Paper, type SceneElement } from '@/engine/types';
import { loadPeer, problem } from '@/features/handoff/link';
import { agreedTimes, deviceName, mergeChoice, rememberAgreed } from '@/features/handoff/payload';
import {
  appAddress,
  codeOf,
  keyOf,
  meetingIdOf,
  newSecret,
  open,
  qrTextOf,
  seal,
  secretFromCode,
} from '@/features/handoff/seal';
import { deleteAsset, getAsset, loadNote, putAsset, saveNote, type NoteMeta } from '@/lib/storage/db';
import { useSettings } from '@/features/settings/settings';
import { assetsIn, diff, type Change } from '@/engine/sync';

/** What an invited person may do. */
export type Rights = 'edit' | 'view';
/** What an invited person keeps: a copy in their library, or nothing once it ends. */
export type Keep = 'copy' | 'live';

export interface Person {
  id: string;
  name: string;
  color: string;
  rights: Rights;
  host?: boolean;
}

/** An invite the host made: its code, and what joining with it allows. */
export interface Invite {
  id: string;
  code: string;
  qrText: string;
  rights: Rights;
  keep: Keep;
  /** Ready to be joined (the introduction service has it). */
  ready: boolean;
  error?: string;
}

/** Colours people are shown in, the host first. */
const COLORS = ['#2f7de1', '#e5487a', '#1fa36b', '#e8890c', '#8b5cf6', '#0ea5b7', '#d9465f', '#6b8e23'];
/** How long a guest tries to reach the host. */
const CONNECT_MS = 25_000;
/** The host says it is still there this often... */
const PING_MS = 4000;
/** ...and a guest who has heard nothing for this long (while looking) takes the board as ended. */
const SILENT_MS = 15_000;

type Msg =
  | { t: 'join'; name: string }
  | {
      t: 'welcome';
      you: string;
      rights: Rights;
      keep: Keep;
      meta: NoteMeta;
      elements: SceneElement[];
      people: Person[];
    }
  | { t: 'change'; from: string; c: Change }
  | { t: 'need'; ids: string[] }
  | { t: 'asset'; id: string; type: string; data: string }
  | { t: 'people'; people: Person[] }
  | { t: 'removed' }
  | { t: 'end' }
  | { t: 'leave' }
  /** The host is still there; sent every few seconds. */
  | { t: 'ping' }
  /** What someone is drawing right now (null once done). */
  | { t: 'ink'; from: string; el: SceneElement | null }
  /** Where someone points (null once their pointer leaves the board). */
  | { t: 'cursor'; from: string; x: number | null; y: number | null };

type Presence = Extract<Msg, { t: 'ink' } | { t: 'cursor' }>;

/** How often ink in progress and pointers are sent, at most. */
const INK_MS = 40;
const CURSOR_MS = 50;
/** A still pointer fades after this long; ink in progress that stopped arriving, sooner. */
const CURSOR_FADE_MS = 3000;
const INK_FADE_MS = 2000;

/** At most one call per `ms`, always ending with the latest value. */
function throttle<T>(fn: (v: T) => void, ms: number): (v: T) => void {
  let last = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { v: T } | null = null;
  return (v: T) => {
    const now = Date.now();
    clearTimeout(timer);
    if (now - last >= ms) {
      last = now;
      pending = null;
      fn(v);
      return;
    }
    pending = { v };
    timer = setTimeout(
      () => {
        last = Date.now();
        const p = pending;
        pending = null;
        if (p) fn(p.v);
      },
      ms - (now - last),
    );
  };
}

/** Where a live board stands, for the screens. */
export interface LiveState {
  role: 'host' | 'guest' | null;
  /** The note being shared. */
  noteId: string | null;
  /** This device's rights on the board (the host can always edit). */
  rights: Rights;
  /** For a guest: whether the board is kept here afterwards. */
  keep: Keep;
  people: Person[];
  /** For the host: the invites made so far. */
  invites: Invite[];
  stage: 'idle' | 'connecting' | 'live' | 'ended' | 'removed' | 'error';
  /** What happened, in a sentence, for ended, removed and error. */
  message: string;
  /** Said once in the library after a guest was taken out of a board that ended. */
  farewell: string;
}

const IDLE: LiveState = {
  role: null,
  noteId: null,
  rights: 'edit',
  keep: 'copy',
  people: [],
  invites: [],
  stage: 'idle',
  message: '',
  farewell: '',
};

export const useLive = create<LiveState>(() => IDLE);

const set = (patch: Partial<LiveState>) => useLive.setState(patch);

/** This person's name on a live board: the one chosen, else the kind of device. */
export function myName(): string {
  const chosen = useSettings.getState().myName.trim();
  if (chosen) return chosen;
  const kind = deviceName();
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

// ── Messages, sealed ─────────────────────────────────────────────────────────

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

/** A picture as a message. */
async function assetMsg(id: string): Promise<Msg | null> {
  const blob = await getAsset(id);
  if (!blob) return null;
  return { t: 'asset', id, type: blob.type, data: toBase64(new Uint8Array(await blob.arrayBuffer())) };
}

/** Said first, unsealed, so a device that came to hand off notes knows this is a live board. */
const HELLO = { t: 'hello', sending: false, mode: 'live' } as const;

/**
 * One connection, every message sealed with the invite's key, in order both ways
 * (sealing and opening take a moment, and must not reorder messages).
 */
class Line {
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

// ── What both ends share: following the board ────────────────────────────────

/** Watches a board for changes made on this device, and applies changes from others. */
abstract class Board {
  protected engine: Engine | null = null;
  private base: SceneElement[] = [];
  private basePaper: Paper | undefined;
  private applying = false;
  private offPersist: (() => void) | null = null;
  /** Saves the note now (the editor's autosave), for an exact time at the end. */
  protected flush: (() => Promise<void>) | null = null;

  constructor(public noteId: string) {}

  /** Others on the board as last heard: their ink in progress and their pointers. */
  private seen = new Map<
    string,
    { el: SceneElement | null; at: { x: number; y: number } | null; inkAt: number; atAt: number }
  >();
  private offPresence: (() => void)[] = [];
  private pruner: ReturnType<typeof setInterval> | undefined;

  /** Stop following the board, without ending anything. */
  protected unfollow(): void {
    this.offPersist?.();
    this.offPersist = null;
    for (const off of this.offPresence) off();
    this.offPresence = [];
    clearInterval(this.pruner);
    this.seen.clear();
    this.engine?.setOthers([]);
  }

  /** Send this device's ink in progress and pointer to the others. */
  private share(engine: Engine): void {
    const ink = throttle((el: SceneElement | null) => this.sendPresence({ t: 'ink', from: this.myId(), el }), INK_MS);
    const point = throttle(
      (at: { x: number; y: number } | null) =>
        this.sendPresence({ t: 'cursor', from: this.myId(), x: at?.x ?? null, y: at?.y ?? null }),
      CURSOR_MS,
    );
    this.offPresence = [
      engine.onDrawing((el) => {
        if (this.canDraw()) ink(el);
      }),
      engine.onPointer(point),
    ];
    this.pruner = setInterval(() => this.fade(), 1000);
  }

  /** Someone else's ink or pointer arrived. */
  protected presence(m: Presence): void {
    if (m.from === this.myId()) return;
    const s = this.seen.get(m.from) ?? { el: null, at: null, inkAt: 0, atAt: 0 };
    if (m.t === 'ink') {
      s.el = m.el;
      s.inkAt = Date.now();
    } else {
      s.at = m.x === null || m.y === null ? null : { x: m.x, y: m.y };
      s.atAt = Date.now();
    }
    this.seen.set(m.from, s);
    this.showOthers();
  }

  /** Others, as the engine draws them; anyone no longer on the board is left out. */
  protected showOthers(): void {
    const people = useLive.getState().people;
    const others = [];
    for (const [id, s] of this.seen) {
      const p = people.find((x) => x.id === id);
      if (p && (s.el || s.at)) others.push({ name: p.name, color: p.color, el: s.el, at: s.at });
    }
    this.engine?.setOthers(others);
  }

  private fade(): void {
    const now = Date.now();
    let changed = false;
    for (const s of this.seen.values()) {
      if (s.at && now - s.atAt > CURSOR_FADE_MS) {
        s.at = null;
        changed = true;
      }
      if (s.el && now - s.inkAt > INK_FADE_MS) {
        s.el = null;
        changed = true;
      }
    }
    if (changed) this.showOthers();
  }

  /** Move the view to where someone is pointing; false if they are not pointing anywhere. */
  follow(personId: string): boolean {
    const at = this.seen.get(personId)?.at;
    if (!at || !this.engine) return false;
    this.engine.lookAt(at.x, at.y);
    return true;
  }

  protected abstract myId(): string;
  /** Whether this device may draw on the board (and so show its ink to others). */
  protected abstract canDraw(): boolean;
  protected abstract sendPresence(m: Presence): void;

  /** Follow this engine; returns a way to stop (the editor closing). */
  attach(engine: Engine, flush: () => Promise<void>): () => void {
    this.unfollow();
    this.engine = engine;
    this.flush = flush;
    this.rebase();
    this.offPersist = engine.onPersist((kind) => {
      if (kind === 'camera' || this.applying) return this.applying && this.rebase();
      const snap = engine.snapshot();
      const c = diff(this.base, snap.elements, this.basePaper, snap.paper);
      this.rebase();
      if (c) this.local(c);
    });
    this.share(engine);
    this.attached(engine);
    return () => {
      this.unfollow();
      this.detached();
      this.engine = null;
    };
  }

  private rebase(): void {
    if (!this.engine) return;
    const snap = this.engine.snapshot();
    this.base = snap.elements.slice();
    this.basePaper = snap.paper;
  }

  /** A change from another device, applied here without being sent back out. */
  protected applyRemote(c: Change): void {
    if (!this.engine) return;
    this.applying = true;
    try {
      this.engine.applyRemote(c);
    } finally {
      this.applying = false;
    }
    this.rebase();
  }

  protected async storeAsset(m: Extract<Msg, { t: 'asset' }>): Promise<boolean> {
    if (await getAsset(m.id)) return false;
    await putAsset(m.id, new Blob([fromBase64(m.data) as BlobPart], { type: m.type }));
    this.engine?.assetArrived();
    return true;
  }

  /** Pictures a change uses that are not on this device yet. */
  protected async missing(c: Change): Promise<string[]> {
    const ids = assetsIn(c);
    const have = await Promise.all(ids.map((id) => getAsset(id)));
    return ids.filter((_, i) => !have[i]);
  }

  /** Remember the note as both devices now hold it, so a later handoff merges cleanly. */
  protected async agree(): Promise<void> {
    try {
      await this.flush?.();
      const note = await loadNote(this.noteId);
      if (note) await rememberAgreed({ [this.noteId]: note.meta.updatedAt });
    } catch {
      // Not saved here (live only), or storage is unavailable: nothing to agree on.
    }
  }

  protected abstract local(c: Change): void;
  protected attached(_engine: Engine): void {}
  protected abstract detached(): void;
}

// ── The host ─────────────────────────────────────────────────────────────────

interface InviteRec {
  info: Invite;
  key: CryptoKey;
  peer: Peer;
}

interface GuestRec {
  person: Person;
  line: Line;
  invite: InviteRec;
}

export class Host extends Board {
  private invites: InviteRec[] = [];
  private guests = new Map<Line, GuestRec>();
  private me: Person = { id: 'host', name: myName(), color: COLORS[0], rights: 'edit', host: true };
  private ended = false;

  private people(): Person[] {
    return [this.me, ...[...this.guests.values()].map((g) => g.person)];
  }

  protected myId(): string {
    return this.me.id;
  }

  protected canDraw(): boolean {
    return true;
  }

  protected sendPresence(m: Presence): void {
    this.broadcast(m);
  }

  /** Tell the screens who is here and which invites exist. */
  publish(): void {
    set({ people: this.people(), invites: this.invites.map((r) => ({ ...r.info })) });
  }

  private broadcast(m: Msg, except?: Line): void {
    for (const line of this.guests.keys()) if (line !== except) line.send(m);
  }

  /** A new invite with these rights; earlier invites keep working. */
  async invite(rights: Rights, keep: Keep): Promise<void> {
    const secret = newSecret();
    const [id, key, PeerClass] = await Promise.all([meetingIdOf(secret), keyOf(secret), loadPeer()]);
    if (this.ended) return;
    const info: Invite = {
      id: newId(),
      code: codeOf(secret),
      qrText: qrTextOf(secret, appAddress(), 'join'),
      rights,
      keep,
      ready: false,
    };
    const peer = new PeerClass(id, { debug: 0 });
    const rec: InviteRec = { info, key, peer };
    this.invites.push(rec);
    peer.on('open', () => {
      info.ready = true;
      this.publish();
    });
    peer.on('error', (e) => {
      // A guest who could not be reached is no reason to close the invite.
      if ((e as { type?: string }).type === 'peer-unavailable') return;
      info.error = problem(e);
      this.publish();
    });
    peer.on('connection', (conn) => this.accept(conn, rec));
    this.publish();
  }

  private accept(conn: DataConnection, invite: InviteRec): void {
    const line = new Line(
      conn,
      invite.key,
      (m) => void this.fromGuest(line, invite, m),
      (plain) => {
        // A device that came to hand off notes: it hears this is a live board, and switches.
        if (plain.t === 'hello' && plain.mode !== 'live') line.close();
      },
      () => this.drop(line),
    );
    conn.on('open', () => conn.send(HELLO));
  }

  private async fromGuest(line: Line, invite: InviteRec, m: Msg): Promise<void> {
    if (this.ended) return;
    const guest = this.guests.get(line);
    if (m.t === 'join') {
      if (guest || !this.engine) return;
      const person: Person = {
        id: newId(),
        name: m.name.slice(0, 40) || 'Guest',
        color: COLORS[(this.guests.size + 1) % COLORS.length],
        rights: invite.info.rights,
      };
      this.guests.set(line, { person, line, invite });
      const note = await loadNote(this.noteId);
      const snap = this.engine.snapshot();
      if (!note) return;
      line.send({
        t: 'welcome',
        you: person.id,
        rights: invite.info.rights,
        keep: invite.info.keep,
        meta: { ...note.meta, paper: snap.paper, pinned: false, folderId: null },
        elements: snap.elements.slice(),
        people: this.people(),
      });
      // The pictures the board uses, after the board itself.
      const ids = new Set<string>();
      for (const el of snap.elements) if (el.type === 'image') ids.add(el.assetId);
      for (const id of ids) {
        const a = await assetMsg(id);
        if (a) line.send(a);
      }
      this.broadcast({ t: 'people', people: this.people() });
      this.publish();
      return;
    }
    if (!guest) return;
    if (m.t === 'change') {
      // A guest who may only look cannot change the board, whatever their device sends.
      if (guest.person.rights !== 'edit') return;
      this.applyRemote(m.c);
      this.broadcast({ t: 'change', from: guest.person.id, c: m.c });
      const need = await this.missing(m.c);
      if (need.length) line.send({ t: 'need', ids: need });
    } else if (m.t === 'need') {
      for (const id of m.ids) {
        const a = await assetMsg(id);
        if (a) line.send(a);
      }
    } else if (m.t === 'asset') {
      // A guest's picture: kept here, and passed to everyone else.
      if (await this.storeAsset(m)) this.broadcast(m, line);
    } else if (m.t === 'leave') {
      this.drop(line);
    } else if (m.t === 'ink' || m.t === 'cursor') {
      // Only those who may edit show ink; the sender is who sent it, whatever it says.
      if (m.t === 'ink' && guest.person.rights !== 'edit') return;
      const msg = { ...m, from: guest.person.id };
      this.presence(msg);
      this.broadcast(msg, line);
    }
  }

  private drop(line: Line): void {
    if (!this.guests.delete(line)) return;
    line.close();
    if (this.ended) return;
    this.broadcast({ t: 'people', people: this.people() });
    this.publish();
    this.showOthers();
  }

  /** Take one person off the board. */
  remove(personId: string): void {
    for (const [line, g] of this.guests) {
      if (g.person.id !== personId) continue;
      line.send({ t: 'removed' });
      this.drop(line);
    }
  }

  protected local(c: Change): void {
    this.broadcast({ t: 'change', from: this.me.id, c });
  }

  protected detached(): void {
    this.end();
  }

  private pinger: ReturnType<typeof setInterval> | undefined;
  /** Closing the app or the tab ends the board, rather than leaving everyone waiting. */
  private onPageHide = () => this.end();

  /** Start saying "still here", and end the board if this page goes away. */
  begin(): void {
    this.pinger = setInterval(() => this.broadcast({ t: 'ping' }), PING_MS);
    window.addEventListener('pagehide', this.onPageHide);
  }

  /** End the board for everyone: each person is told, then let go. */
  end(): void {
    if (this.ended) return;
    this.ended = true;
    clearInterval(this.pinger);
    window.removeEventListener('pagehide', this.onPageHide);
    this.unfollow();
    this.broadcast({ t: 'end' });
    const lines = [...this.guests.keys()];
    for (const line of lines) line.close();
    this.guests.clear();
    const peers = this.invites.map((r) => r.peer);
    // The connections close once "end" has left; the introductions after that.
    void Promise.all(lines.map((l) => l.drain())).then(() => setTimeout(() => peers.forEach((p) => p.destroy()), 1000));
    void this.agree();
    if (current === this) current = null;
    useLive.setState(IDLE);
  }
}

// ── A guest ──────────────────────────────────────────────────────────────────

export interface Welcome {
  meta: NoteMeta;
  elements: SceneElement[];
  keep: Keep;
}

export class Guest extends Board {
  private peer: Peer | null = null;
  private line: Line | null = null;
  private me = '';
  private rights: Rights = 'view';
  private keep: Keep = 'copy';
  /** Changes that came before the board was open here. */
  private pending: Change[] = [];
  /** Pictures put here for this board, let go afterwards if it is not kept. */
  private borrowed = new Set<string>();
  private over = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private code: string,
    private onWelcome: (w: Welcome) => void,
  ) {
    super('');
  }

  start(): void {
    const secret = secretFromCode(this.code);
    if (!secret) return this.fail("That isn't a Glassnote code. Check it and try again.");
    set({ ...IDLE, role: 'guest', stage: 'connecting' });
    void (async () => {
      try {
        const [id, key, PeerClass] = await Promise.all([meetingIdOf(secret), keyOf(secret), loadPeer()]);
        if (this.over) return;
        const peer = new PeerClass({ debug: 0 });
        this.peer = peer;
        this.timer = setTimeout(() => this.fail(problem({ type: 'network' })), CONNECT_MS);
        peer.on('error', (e) => this.fail(problem(e)));
        peer.on('open', () => {
          const conn = peer.connect(id, { reliable: true });
          this.line = new Line(
            conn,
            key,
            (m) => void this.fromHost(m),
            (plain) => {
              if (plain.t === 'hello' && plain.mode !== 'live')
                this.fail('That code is for handing off notes. Type it under Receive instead.');
            },
            () => this.lost(),
          );
          conn.on('open', () => {
            clearTimeout(this.timer);
            conn.send(HELLO);
            this.line?.send({ t: 'join', name: myName() });
          });
        });
      } catch (err) {
        this.fail(problem(err));
      }
    })();
  }

  private fail(message: string): void {
    if (this.over) return;
    this.close();
    set({ stage: 'error', message });
  }

  private lost(): void {
    if (this.over) return;
    this.finish('ended', 'The connection to the live board was lost.');
  }

  /** When the host was last heard from; a silent host has gone. */
  private heard = Date.now();
  private watchdog: ReturnType<typeof setInterval> | undefined;
  /** Back from the background: timers slept too, so start counting afresh. */
  private onVisible = () => {
    if (document.visibilityState === 'visible') this.heard = Date.now();
  };

  private watch(): void {
    this.heard = Date.now();
    document.addEventListener('visibilitychange', this.onVisible);
    this.watchdog = setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - this.heard > SILENT_MS) {
        this.finish('ended', 'Lost touch with the host, so the live board ended.');
      }
    }, 3000);
  }

  private async fromHost(m: Msg): Promise<void> {
    if (this.over) return;
    this.heard = Date.now();
    if (m.t === 'welcome') {
      this.me = m.you;
      this.rights = m.rights;
      this.keep = m.keep;
      this.noteId = m.meta.id;
      set({
        role: 'guest',
        noteId: m.meta.id,
        rights: m.rights,
        keep: m.keep,
        people: m.people,
        stage: 'live',
        message: '',
      });
      this.watch();
      if (m.keep === 'copy') await keepCopy(m.meta, m.elements);
      this.onWelcome({ meta: m.meta, elements: m.elements, keep: m.keep });
    } else if (m.t === 'change') {
      if (this.engine) this.applyRemote(m.c);
      else this.pending.push(m.c);
      const need = await this.missing(m.c);
      if (need.length && m.from !== this.me) this.line?.send({ t: 'need', ids: need });
    } else if (m.t === 'asset') {
      if (await this.storeAsset(m)) this.borrowed.add(m.id);
    } else if (m.t === 'need') {
      for (const id of m.ids) {
        const a = await assetMsg(id);
        if (a) this.line?.send(a);
      }
    } else if (m.t === 'people') {
      set({ people: m.people });
      this.showOthers();
    } else if (m.t === 'ink' || m.t === 'cursor') {
      this.presence(m);
    } else if (m.t === 'removed') {
      this.finish('removed', 'The host took you off the board.');
    } else if (m.t === 'end') {
      this.finish('ended', 'The host ended the live board.');
    }
  }

  protected myId(): string {
    return this.me;
  }

  protected canDraw(): boolean {
    return this.rights === 'edit';
  }

  protected sendPresence(m: Presence): void {
    this.line?.send(m);
  }

  protected attached(engine: Engine): void {
    for (const c of this.pending) this.applyRemote(c);
    this.pending = [];
    engine.setViewOnly(this.rights === 'view');
  }

  protected local(c: Change): void {
    if (this.rights !== 'edit') return;
    this.line?.send({ t: 'change', from: this.me, c });
  }

  protected detached(): void {
    // Closing the board here leaves it.
    this.leave();
  }

  /** Leave the board. */
  leave(): void {
    if (this.over) return;
    this.line?.send({ t: 'leave' });
    this.finish('ended', 'You left the live board.');
  }

  private finish(stage: 'ended' | 'removed' | null, message: string): void {
    const engine = this.engine;
    this.unfollow();
    this.close();
    if (this.keep === 'copy') void this.agree();
    else void this.letGo();
    engine?.setViewOnly(false);
    // Taken out of the board: the editor closes it, and the library says why.
    if (stage)
      set({
        stage,
        message,
        people: [],
        farewell: `${message} ${this.keep === 'copy' ? 'Your copy is in your notes.' : 'Nothing was kept on this device.'}`,
      });
    else useLive.setState(IDLE);
  }

  /** A board that is not kept: the pictures borrowed for it go too. */
  private async letGo(): Promise<void> {
    for (const id of this.borrowed) await deleteAsset(id).catch(() => undefined);
  }

  private close(): void {
    this.over = true;
    clearTimeout(this.timer);
    clearInterval(this.watchdog);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.line?.close();
    const peer = this.peer;
    setTimeout(() => peer?.destroy(), 600);
    if (current === this) current = null;
  }
}

/**
 * A board kept here: saved under the same note id (as a handoff would), keeping this
 * device's own version alongside if it was changed here since the two last agreed.
 */
async function keepCopy(meta: NoteMeta, elements: SceneElement[]): Promise<void> {
  const here = await loadNote(meta.id);
  if (here) {
    const agreed = (await agreedTimes())[meta.id];
    if (mergeChoice(here.meta, meta, agreed) === 'both') {
      await saveNote(
        { ...here.meta, id: newId(), pinned: false, title: `${here.meta.title} (from this ${deviceName()})` },
        here.elements,
      );
    }
  }
  await saveNote({ ...meta, folderId: here?.meta.folderId ?? null, pinned: here?.meta.pinned ?? false }, elements);
}

// ── The one live board on this device ────────────────────────────────────────

let current: Host | Guest | null = null;

/** The live board this device is on, if any. */
export const liveBoard = (): Host | Guest | null => current;

/** Start sharing the board open in this engine; returns the host to make invites with. */
export function startHosting(noteId: string, engine: Engine, flush: () => Promise<void>): Host {
  if (current instanceof Host && current.noteId === noteId) return current;
  if (current instanceof Guest) current.leave();
  else current?.end();
  stopHosting();
  const host = new Host(noteId);
  current = host;
  set({ ...IDLE, role: 'host', noteId, stage: 'live' });
  host.publish();
  // The editor already has the board open: follow it now; closing the editor ends the board.
  hostDetach = host.attach(engine, flush);
  host.begin();
  // For poking at from the browser console during development only; never in a build.
  if (import.meta.env.DEV) (window as { __live?: Host | Guest }).__live = host;
  return host;
}

let hostDetach: (() => void) | null = null;

/** The editor closed the board being hosted. */
export function stopHosting(): void {
  hostDetach?.();
  hostDetach = null;
}

/** Join a live board with a code (typed, scanned or from a link). */
export function joinBoard(code: string, onWelcome: (w: Welcome) => void): Guest {
  if (current instanceof Guest) current.leave();
  else current?.end();
  const guest = new Guest(code, onWelcome);
  current = guest;
  if (import.meta.env.DEV) (window as { __live?: Host | Guest }).__live = guest;
  guest.start();
  return guest;
}

/** Back to no board, once its ending has been seen. */
export function clearLive(): void {
  if (!current) useLive.setState({ ...IDLE, farewell: useLive.getState().farewell });
}

/** The library has said why the board closed. */
export function clearFarewell(): void {
  if (useLive.getState().farewell) useLive.setState({ farewell: '' });
}
