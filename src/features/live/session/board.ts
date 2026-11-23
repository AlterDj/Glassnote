/** What host and guest share: following the board, and seeing each other. */

import type { Engine } from '@/engine/engine';
import { type Paper, type SceneElement } from '@/engine/types';
import { rememberAgreed } from '@/features/handoff';
import { getAsset, loadNote, putAsset } from '@/lib/storage/db';
import { assetsIn, diff, type Change } from '@/engine/sync';
import type { Msg, Presence } from './types';
import { useLive } from './store';
import { fromBase64 } from './line';

/** How often ink in progress and pointers are sent, at most. */
export const INK_MS = 40;
export const CURSOR_MS = 50;
/** A still pointer fades after this long; ink in progress that stopped arriving, sooner. */
export const CURSOR_FADE_MS = 3000;
export const INK_FADE_MS = 2000;

/** At most one call per `ms`, always ending with the latest value. */
export function throttle<T>(fn: (v: T) => void, ms: number): (v: T) => void {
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

/** Watches a board for changes made on this device, and applies changes from others. */
export abstract class Board {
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
