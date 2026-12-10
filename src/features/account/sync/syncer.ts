import { newId, type SceneElement } from '@/engine/types';
import { assetIdsIn, DEFAULT_TITLE, type Folder, type NoteMeta } from '@/lib/storage/db';
import type { Handwriting } from '@/lib/storage/handwriting';
import { findFolds, fold } from './fold';
import { mergeDetails, mergeElements, noteKey, printsOf, type Prints } from './merge';
import { fingerprint, stable } from './stable';
import { TooSlow } from './timing';
import type { FolderDoc, HandwritingDoc, Local, NoteDoc, NoteUpload, Remote, SyncState } from './types';

/**
 * Keeps this device and the account in step. The account holds the notes; this device
 * keeps a working copy, so writing never waits for a connection. Each round brings in
 * what changed in the account, then sends what changed here. A note changed on both
 * sides is merged (see merge.ts): there is only ever one of it.
 */

export type SyncPhase = 'starting' | 'syncing' | 'synced' | 'offline' | 'error';
export interface SyncStatus {
  phase: SyncPhase;
  /** When everything was last in step. */
  at: number | null;
  /** How far along a round with several notes is. */
  done?: number;
  total?: number;
  /** Why it could not sync, when there is something to say about it. */
  reason?: 'slow' | 'full';
}

/** The note open in the editor, which takes changes from other devices as they come. */
export interface OpenNote {
  id: string;
  /**
   * The note as it now is: its details, and its contents with what they were before
   * (null when only the details changed).
   */
  apply(meta: NoteMeta, elements: SceneElement[] | null, before: SceneElement[] | null): void;
}

export interface SyncerOptions {
  onStatus?(s: SyncStatus): void;
  /** A note changed here by syncing, for other windows that have it open. */
  onApplied?(meta: NoteMeta, elements: SceneElement[] | null, before: SceneElement[] | null): void;
  /** How long changes here rest before they are sent. */
  delay?: number;
}

export const folderKey = (f: Pick<Folder, 'name'>) => JSON.stringify([f.name]);

const DEFAULT_CAMERA = { x: 0, y: 0, zoom: 1 };
/** After a failure, try again this much later, twice as long each time it fails again. */
const RETRY_MS = 5_000;
const RETRY_MAX_MS = 5 * 60_000;
/** Back after this long away, the connection is opened afresh. */
const AWAY_MS = 20_000;

/** Not a word from the account this long after starting: say so. */
const QUIET_MS = 30_000;

/** Thrown to leave a round once syncing has stopped. */
class Stopped extends Error {}

/** A failure of the connection rather than of one note. */
function connectionLost(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return err instanceof TooSlow || err instanceof TypeError || code === 'unavailable' || code === 'deadline-exceeded';
}

/** Changed here since it was last in step. */
function dirty(n: NoteMeta, state: SyncState): boolean {
  const seen = state.notes[n.id];
  return !seen || n.updatedAt !== seen.updatedAt || noteKey(n) !== seen.key;
}

/** The blank note a new device starts with, or one thrown away before it was ever sent. */
async function notWorthSending(n: NoteMeta, state: SyncState, local: Local): Promise<boolean> {
  if (state.notes[n.id]) return false;
  if (n.deletedAt) return true;
  return n.title === DEFAULT_TITLE && (await local.elements(n.id)).length === 0;
}

/** The notes written here that the account doesn't have yet, by id. */
export async function unsentNotes(local: Local): Promise<string[]> {
  const state = await local.state();
  const out: string[] = [];
  for (const n of await local.listNotes()) {
    if (dirty(n, state) && !(await notWorthSending(n, state, local))) out.push(n.id);
  }
  return out;
}

export class Syncer {
  private notes: Map<string, NoteDoc> | null = null;
  private folders: FolderDoc[] | null = null;
  private hw: HandwritingDoc | null | undefined = undefined;
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private offs: (() => void)[] = [];
  private unwatch: (() => void) | null = null;
  private stopped = false;
  private busy = false;
  private open: OpenNote | null = null;
  private lastSynced: number | null = null;
  private failures = 0;
  /** Notes that failed last time go last, so they never hold up the rest. */
  private trouble = new Set<string>();
  private awaySince: number | null = null;
  private onStatus: (s: SyncStatus) => void;
  private onApplied: NonNullable<SyncerOptions['onApplied']>;
  private delay: number;

  constructor(
    private remote: Remote,
    private local: Local,
    /** What kind of device this is. */
    private device: string,
    { onStatus = () => {}, onApplied = () => {}, delay = 800 }: SyncerOptions = {},
  ) {
    this.onStatus = onStatus;
    this.onApplied = onApplied;
    this.delay = delay;
  }

  start(): void {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    this.onStatus({ phase: offline ? 'offline' : 'starting', at: null });
    this.watch();
    const quiet = setTimeout(() => !this.heard() && this.failed(new TooSlow('the account')), QUIET_MS);
    this.offs.push(() => clearTimeout(quiet));
    // Hidden, the app may be put to sleep any moment: what changed goes out at once.
    const rest = () => (typeof document !== 'undefined' && document.visibilityState === 'hidden' ? 0 : this.delay);
    this.offs.push(this.local.onChange(() => this.soon(rest())));
    if (typeof window === 'undefined') return;
    const online = () => this.check(true);
    const seen = () => {
      if (document.visibilityState === 'hidden') {
        this.awaySince = Date.now();
        return this.soon(0);
      }
      const away = this.awaySince === null ? 0 : Date.now() - this.awaySince;
      this.awaySince = null;
      this.check(away > AWAY_MS);
    };
    window.addEventListener('online', online);
    document.addEventListener('visibilitychange', seen);
    this.offs.push(() => {
      window.removeEventListener('online', online);
      document.removeEventListener('visibilitychange', seen);
    });
  }

  /** The account has said what it holds. */
  private heard(): boolean {
    return !!this.notes && !!this.folders && this.hw !== undefined;
  }

  private watch(): void {
    this.unwatch?.();
    this.unwatch = this.remote.watch(
      (docs) => {
        // What this device just sent may not be in the list yet: the newest of each counts.
        const known = this.notes;
        this.notes = new Map(docs.map((d) => [d.id, d]));
        for (const d of known?.values() ?? []) if ((this.notes.get(d.id)?.rev ?? 0) < d.rev) this.notes.set(d.id, d);
        this.soon(0);
      },
      (docs) => {
        this.folders = docs;
        this.soon(0);
      },
      (doc) => {
        this.hw = doc;
        this.soon(0);
      },
      (err) => {
        // Firestore ends the watch when it fails: it starts again with the next try.
        this.unwatch = null;
        this.failed(err);
      },
    );
  }

  /** Stop syncing. A round under way changes nothing more, here or in the account. */
  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.unwatch?.();
    for (const off of this.offs) off();
    this.offs = [];
  }

  /** Tell the syncer which note is open in the editor (null when none is). */
  setOpen(note: OpenNote | null): void {
    this.open = note;
    this.soon(0);
  }

  /** Ask for anything newer now, opening the connection afresh if it may have gone stale. */
  check(reconnect = false): void {
    if (reconnect && !this.busy) void this.remote.wake().catch(() => undefined);
    this.soon(0);
  }

  /** Sync a moment from now; again calls push it back. */
  soon(ms: number): void {
    if (this.stopped) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), ms);
  }

  /** Sync now, after any round already going, and wait for it. */
  run(): Promise<void> {
    this.queue = this.queue
      .then(() => {
        this.busy = true;
        return this.local.alone(() => this.round());
      })
      .catch((err) => this.failed(err))
      .finally(() => {
        this.busy = false;
      });
    return this.queue;
  }

  private failed(err: unknown): void {
    if (this.stopped || err instanceof Stopped) return;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!offline) console.error('Syncing failed', err);
    const full = (err as { code?: string } | null)?.code === 'resource-exhausted';
    this.onStatus({
      phase: offline ? 'offline' : 'error',
      at: this.lastSynced,
      ...(full ? { reason: 'full' } : connectionLost(err) ? { reason: 'slow' } : {}),
    });
    this.soon(Math.min(RETRY_MAX_MS, RETRY_MS * 2 ** this.failures++));
  }

  /** Every change made by a round asks first whether syncing is still on. */
  private still(): void {
    if (this.stopped) throw new Stopped();
  }

  private async save(state: SyncState): Promise<void> {
    this.still();
    await this.local.setState(state);
  }

  private async round(): Promise<void> {
    if (this.stopped) return;
    if (!this.unwatch) this.watch();
    if (!this.heard()) return;
    const state = await this.local.state();
    await this.pullFolders(state);
    await this.pushFolders(state);
    const failure = await this.syncNotes(state);
    await this.syncHandwriting(state);
    this.still();
    if (failure) throw failure;
    this.failures = 0;
    this.lastSynced = Date.now();
    this.onStatus({ phase: 'synced', at: this.lastSynced });
  }

  // ── Folders: the newest change wins ──────────────────────────────────────────

  private async pullFolders(state: SyncState): Promise<void> {
    const here = new Map((await this.local.listFolders()).map((f) => [f.id, f]));
    for (const d of this.folders ?? []) {
      const seen = state.folders[d.id];
      const mine = here.get(d.id);
      if (d.gone) {
        this.still();
        if (mine) await this.local.deleteFolder(d.id);
        if (seen === undefined) continue;
        delete state.folders[d.id];
      } else {
        const theirs = folderKey(d);
        if (seen === theirs) continue;
        // Renamed on both sides: this device's name is sent next.
        if (mine && seen !== undefined && folderKey(mine) !== seen) continue;
        this.still();
        await this.local.putFolder({ id: d.id, name: d.name, createdAt: d.createdAt });
        state.folders[d.id] = theirs;
      }
      await this.save(state);
    }
  }

  private async pushFolders(state: SyncState): Promise<void> {
    const here = await this.local.listFolders();
    const send = async (f: FolderDoc) => {
      this.still();
      await this.remote.putFolder(f);
      // The account's list catches up in a moment; until then this is how it stands.
      this.folders = [...(this.folders ?? []).filter((d) => d.id !== f.id), f];
    };
    for (const f of here) {
      const key = folderKey(f);
      if (state.folders[f.id] === key) continue;
      await send({ id: f.id, name: f.name, createdAt: f.createdAt });
      state.folders[f.id] = key;
      await this.save(state);
    }
    const ids = new Set(here.map((f) => f.id));
    for (const id of Object.keys(state.folders)) {
      if (ids.has(id)) continue;
      await send({ id, name: '', createdAt: 0, gone: true });
      delete state.folders[id];
      await this.save(state);
    }
  }

  // ── Notes ────────────────────────────────────────────────────────────────────

  /**
   * Bring in and send every note that changed, the newest first. A note that fails is
   * left for the next round and the others go on, unless the connection itself is gone.
   * Gives what went wrong, if anything did.
   */
  private async syncNotes(state: SyncState): Promise<unknown> {
    const here = new Map((await this.local.listNotes()).map((n) => [n.id, n]));
    // What to do for each note: bring it in, send it, or first one and then the other.
    const todo = new Map<string, { at: number; work: (() => Promise<void>)[] }>();
    const add = (id: string, at: number, work: () => Promise<void>) => {
      const t = todo.get(id);
      todo.set(id, { at: Math.max(at, t?.at ?? 0), work: [...(t?.work ?? []), work] });
    };
    for (const d of this.notes?.values() ?? []) {
      const seen = state.notes[d.id];
      const mine = here.get(d.id);
      if (seen ? d.rev <= seen.rev : d.gone && !mine) continue;
      add(d.id, d.updatedAt ?? 0, () => this.pull(d, state));
    }
    for (const n of here.values()) {
      if (!dirty(n, state) || (await notWorthSending(n, state, this.local))) continue;
      add(n.id, n.updatedAt, () => this.push(n.id, state));
    }
    const last = (id: string) => (this.trouble.has(id) ? 1 : 0);
    const order = [...todo].sort(([a, x], [b, y]) => last(a) - last(b) || y.at - x.at);

    let failure: unknown = null;
    let lost = 0;
    for (const [i, [id, { work }]] of order.entries()) {
      this.still();
      this.onStatus({ phase: 'syncing', at: this.lastSynced, done: i, total: order.length });
      try {
        for (const step of work) await step();
        this.trouble.delete(id);
        lost = 0;
      } catch (err) {
        if (err instanceof Stopped) throw err;
        this.trouble.add(id);
        failure ??= err;
        // Two in a row with no answer is the connection, not the note.
        if (connectionLost(err) && ++lost >= 2) break;
        if ((err as { code?: string } | null)?.code === 'resource-exhausted') break;
      }
    }
    if (failure) return failure;
    await this.forgetDeleted(state);
    if (!state.folded) await this.foldCopies(state);
    return null;
  }

  /** Once, with all of the account's notes here: copies go back into their note. */
  private async foldCopies(state: SyncState): Promise<void> {
    const folds = await findFolds(this.local);
    // Never under someone's pen: it waits until that note is closed.
    if (folds.notes.some((f) => [f.keep, ...f.remove].some((n) => n.id === this.open?.id))) return;
    this.still();
    await fold(this.local, folds);
    state.folded = true;
    await this.save(state);
    if (folds.notes.length || folds.folders.length) this.soon(0);
  }

  /** Deleted for good here (the trash emptied): it goes from every device. */
  private async forgetDeleted(state: SyncState): Promise<void> {
    const ids = new Set((await this.local.listNotes()).map((n) => n.id));
    for (const id of Object.keys(state.notes)) {
      if (ids.has(id)) continue;
      this.still();
      const rev = await this.remote.forgetNote(id);
      this.notes?.set(id, { id, rev, gone: true } as NoteDoc);
      await this.forgotten(id, state);
    }
  }

  private async forgotten(id: string, state: SyncState): Promise<void> {
    if (state.notes[id]) {
      delete state.notes[id];
      await this.save(state);
    }
    this.still();
    await this.local.setPrints(id, null);
  }

  /** The note's elements as last in step, to tell what changed since. */
  private async baseOf(id: string, state: SyncState): Promise<Prints | null> {
    const seen = state.notes[id];
    if (!seen) return null;
    const p = await this.local.prints(id);
    return (p?.sending && p.sending.stamp === seen.stamp ? p.sending.prints : p?.base) ?? null;
  }

  /** Bring a note in from the account, merged with what changed here. */
  private async pull(d: NoteDoc, state: SyncState): Promise<void> {
    // An upload of this device's own that it never heard the end of: nothing new.
    const sent = (await this.local.prints(d.id))?.sending;
    if (sent && d.stamp === sent.stamp && !d.gone) {
      state.notes[d.id] = { rev: d.rev, updatedAt: sent.updatedAt, key: sent.key, data: d.data, stamp: d.stamp };
      return this.save(state);
    }
    const seen = state.notes[d.id];
    const first = (await this.local.listNotes()).find((n) => n.id === d.id);
    if (d.gone) return this.pullDeleted(d, first, state);
    // Deleted for good here and not written in there since: it is forgotten at the end.
    if (!first && seen && d.data === seen.data) return;

    // Fetched before looking at this device's copy, which may change while that takes.
    const fetched = d.data && (d.data !== seen?.data || !first) ? await this.contents(d.data) : null;
    const mine = (await this.local.listNotes()).find((n) => n.id === d.id);
    const before = mine ? await this.local.elements(d.id) : null;
    const theirs = this.metaOf(d, mine);
    const base = await this.baseOf(d.id, state);

    let meta = theirs;
    let elements = fetched;
    if (mine && before && dirty(mine, state)) {
      const theirElements = fetched ?? before;
      const later = mine.updatedAt > d.updatedAt;
      const wroteIn = { mine: !seen || mine.updatedAt !== seen.updatedAt, theirs: !!fetched };
      // With the same contents in the account as last time, whatever differs is from here.
      const merged = fetched ? mergeElements(base, before, fetched, later) : before;
      const details = mergeDetails(seen?.key || null, mine, theirs, later, wroteIn);
      const same = fetched ? stable(merged) === stable(theirElements) : !wroteIn.mine;
      elements = fetched && merged;
      const { deletedAt, ...rest } = details;
      meta = { ...theirs, ...rest, deletedAt: deletedAt ?? undefined };
      if (!deletedAt) delete meta.deletedAt;
      // Something from here is in it: it counts as changed, and goes out next.
      if (!same) meta.updatedAt = Math.max(mine.updatedAt, d.updatedAt + 1);
    }

    this.still();
    if (!(await this.local.replaceNote(meta, elements ?? undefined, mine?.updatedAt ?? null))) {
      // Written in this very moment: once more, with that.
      return this.soon(0);
    }
    const prints = fetched ? printsOf(fetched) : base;
    this.still();
    await this.local.setPrints(d.id, { base: prints });
    state.notes[d.id] = { rev: d.rev, updatedAt: d.updatedAt, key: noteKey(theirs), data: d.data, stamp: d.stamp };
    await this.save(state);
    if (this.open?.id === d.id) this.open.apply(meta, elements, elements && before);
    this.onApplied(meta, elements, elements && before);
  }

  /** A note deleted for good elsewhere goes here too, unless it holds writing never sent. */
  private async pullDeleted(d: NoteDoc, mine: NoteMeta | undefined, state: SyncState): Promise<void> {
    const seen = state.notes[d.id];
    const wroteIn = mine && !mine.deletedAt && mine.updatedAt !== seen?.updatedAt;
    if (wroteIn && !(await notWorthSending(mine, state, this.local))) {
      state.notes[d.id] = { rev: d.rev, updatedAt: -1, key: '' };
      await this.save(state);
      await this.local.setPrints(d.id, null);
      return this.soon(0);
    }
    this.still();
    if (mine) await this.local.deleteNote(d.id);
    await this.forgotten(d.id, state);
  }

  private async push(id: string, state: SyncState): Promise<void> {
    const n = (await this.local.listNotes()).find((m) => m.id === id);
    if (!n || !dirty(n, state)) return;
    const seen = state.notes[id];
    const contentsChanged = !seen || n.updatedAt !== seen.updatedAt || !seen.data;
    const elements = contentsChanged ? await this.local.elements(id) : null;
    if (elements) await this.sendAssets(elements, state);
    const base = await this.baseOf(id, state);
    // Noted before it goes, so if the answer is lost this device still knows its own.
    const sending = {
      stamp: newId(),
      updatedAt: n.updatedAt,
      key: noteKey(n),
      prints: elements ? printsOf(elements) : base,
    };
    this.still();
    await this.local.setPrints(id, { base, sending });
    this.still();
    const doc = await this.remote.putNote({ ...this.upload(n), stamp: sending.stamp }, elements, seen?.rev ?? 0);
    // Another device got there first: the account says so in a moment, and they are merged.
    if (!doc) return this.soon(this.delay);
    if ((this.notes?.get(id)?.rev ?? 0) < doc.rev) this.notes?.set(id, doc);
    const { stamp, updatedAt, key } = sending;
    state.notes[id] = { rev: doc.rev, updatedAt, key, data: doc.data, stamp };
    await this.save(state);
  }

  private upload(n: NoteMeta): NoteUpload {
    return {
      id: n.id,
      title: n.title,
      folderId: n.folderId ?? null,
      pinned: !!n.pinned,
      paper: n.paper,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
      deletedAt: n.deletedAt ?? null,
      by: this.device,
    };
  }

  private metaOf(d: NoteDoc, mine: NoteMeta | null | undefined): NoteMeta {
    return {
      id: d.id,
      title: d.title,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
      paper: d.paper,
      camera: mine?.camera ?? DEFAULT_CAMERA,
      folderId: d.folderId ?? null,
      pinned: !!d.pinned,
      ...(d.deletedAt ? { deletedAt: d.deletedAt } : {}),
    };
  }

  /** A note's contents from the account, with the pictures it shows. */
  private async contents(path: string): Promise<SceneElement[]> {
    const elements = await this.remote.getContents(path);
    for (const id of assetIdsIn(elements)) {
      if (await this.local.getAsset(id)) continue;
      const blob = await this.remote.getAsset(id);
      this.still();
      if (blob) await this.local.putAsset(id, blob);
    }
    return elements;
  }

  /** Pictures a note shows that the account doesn't have yet. Each is sent once. */
  private async sendAssets(elements: SceneElement[], state: SyncState): Promise<void> {
    const known = new Set(state.assets);
    for (const id of assetIdsIn(elements)) {
      if (known.has(id)) continue;
      if (!(await this.remote.hasAsset(id))) {
        const blob = await this.local.getAsset(id);
        if (!blob) continue;
        this.still();
        await this.remote.putAsset(id, blob);
      }
      known.add(id);
      state.assets.push(id);
      await this.save(state);
    }
  }

  // ── Handwriting: letter by letter, the newest wins ────────────────────────────

  private async syncHandwriting(state: SyncState): Promise<void> {
    const keyOf = (h: Handwriting | null) => (h && Object.keys(h.glyphs).length ? fingerprint(stable(h)) : null);
    const mine: Handwriting | null = await this.local.handwriting();
    const myKey = keyOf(mine);
    const theirKey = this.hw?.key ?? null;
    const seen = state.handwriting ?? {};
    const changedHere = myKey !== null && myKey !== seen.mine;
    const changedThere = theirKey !== null && theirKey !== seen.theirs;
    if (!changedHere && !changedThere) return;

    const theirs = changedThere && this.hw ? await this.remote.getHandwriting(this.hw) : null;
    let table = changedHere ? mine : theirs;
    if (changedHere && mine && theirs) {
      // On joining, the account's letters stand and this device's fill the gaps.
      const [under, over] = seen.mine === undefined ? [mine, theirs] : [theirs, mine];
      table = { ...over, glyphs: { ...under.glyphs, ...over.glyphs } };
    }
    const key = keyOf(table);
    if (!table || !key) return;
    this.still();
    if (key !== myKey) await this.local.setHandwriting(table);
    if (key !== theirKey) {
      const at = Date.now();
      await this.remote.putHandwriting(table, key, at);
      if (this.hw) this.hw = { ...this.hw, key, updatedAt: at };
    }
    state.handwriting = { mine: keyOf(await this.local.handwriting()) ?? undefined, theirs: key };
    await this.save(state);
  }
}
