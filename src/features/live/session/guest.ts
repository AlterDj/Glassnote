/** A guest: a device that joined someone else's board. */

import type Peer from 'peerjs';
import type { Engine } from '@/engine/engine';
import { newId, type SceneElement } from '@/engine/types';
import {
  agreedTimes,
  deviceName,
  keyOf,
  loadPeer,
  meetingIdOf,
  mergeChoice,
  problem,
  secretFromCode,
} from '@/features/handoff';
import { deleteAsset, loadNote, saveNote, type NoteMeta } from '@/lib/storage/db';
import { type Change } from '@/engine/sync';
import type { Keep, Msg, Presence, Rights } from './types';
import { IDLE, myName, releaseCurrent, setLive, useLive } from './store';
import { assetMsg, HELLO, Line } from './line';
import { Board } from './board';

/** How long a guest tries to reach the host. */
export const CONNECT_MS = 25_000;
/** ...and a guest who has heard nothing for this long (while looking) takes the board as ended. */
export const SILENT_MS = 15_000;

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
    setLive({ ...IDLE, role: 'guest', stage: 'connecting' });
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
    setLive({ stage: 'error', message });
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
      setLive({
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
      setLive({ people: m.people });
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
      setLive({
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
    releaseCurrent(this);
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
