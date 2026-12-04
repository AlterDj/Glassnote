import { newId, type SceneElement } from '@/engine/types';
import { assetIdsIn, type Folder, type NoteMeta } from '@/lib/storage/db';
import type { Handwriting } from '@/lib/storage/handwriting';
import type { FolderDoc, HandwritingDoc, Local, NoteDoc, NoteUpload, Remote, SyncState } from './types';

/**
 * Keeps this device and the account in step. This device's storage stays the truth for
 * what is open here; each pass brings in what changed in the account, then sends what
 * changed here. A note changed on both sides is kept twice, so no writing is lost.
 */

export type SyncPhase = 'starting' | 'syncing' | 'synced' | 'offline' | 'error';
export interface SyncStatus {
  phase: SyncPhase;
  /** When everything was last in step. */
  at: number | null;
}

/** The note open in the editor, which takes changes from other devices as they come. */
export interface OpenNote {
  id: string;
  /**
   * The note as it now is in the account: its details, and its contents with what they
   * were before (null when only the details changed).
   */
  apply(meta: NoteMeta, elements: SceneElement[] | null, before: SceneElement[] | null): void;
}

/** JSON with object keys in order, so the same value always reads the same after a round trip. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

/** What of a note's details syncs (not where it is looked at: that stays per device). */
export const noteKey = (n: Pick<NoteMeta, 'title' | 'folderId' | 'pinned' | 'paper'> & { deletedAt?: number | null }) =>
  stable([n.title, n.folderId ?? null, !!n.pinned, n.deletedAt ?? null, n.paper]);
export const folderKey = (f: Pick<Folder, 'name'>) => JSON.stringify([f.name]);

/** A short fingerprint of some text. */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${text.length.toString(36)}-${(h >>> 0).toString(36)}`;
}

const DEFAULT_CAMERA = { x: 0, y: 0, zoom: 1 };
/** After a failure, try again this much later. */
const RETRY_MS = 30_000;

export class Syncer {
  private notes: NoteDoc[] | null = null;
  private folders: FolderDoc[] | null = null;
  private hw: HandwritingDoc | null | undefined = undefined;
  private queue: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private offs: (() => void)[] = [];
  private stopped = false;
  private open: OpenNote | null = null;

  constructor(
    private remote: Remote,
    private local: Local,
    /** What kind of device this is, to name copies kept from it. */
    private device: string,
    private onStatus: (s: SyncStatus) => void = () => {},
    /** How long changes here rest before they are sent. */
    private delay = 3000,
  ) {}

  start(): void {
    this.onStatus({ phase: 'starting', at: null });
    this.offs.push(
      this.remote.watch(
        (docs) => {
          this.notes = docs;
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
        (err) => this.failed(err),
      ),
      this.local.onChange(() => this.soon(this.delay)),
    );
    if (typeof window !== 'undefined') {
      const online = () => this.soon(0);
      window.addEventListener('online', online);
      this.offs.push(() => window.removeEventListener('online', online));
    }
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    for (const off of this.offs) off();
    this.offs = [];
  }

  /** Tell the syncer which note is open in the editor (null when none is). */
  setOpen(note: OpenNote | null): void {
    this.open = note;
  }

  /** Sync a moment from now; again calls push it back. */
  soon(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(), ms);
  }

  /** Sync now, after any pass already going, and wait for it. */
  run(): Promise<void> {
    this.queue = this.queue.then(() => this.pass()).catch((err) => this.failed(err));
    return this.queue;
  }

  private failed(err: unknown): void {
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!offline) console.error('Syncing failed', err);
    this.onStatus({ phase: offline ? 'offline' : 'error', at: null });
    if (!this.stopped) this.soon(RETRY_MS);
  }

  private async pass(): Promise<void> {
    // Wait until the account has said what it holds.
    if (this.stopped || !this.notes || !this.folders || this.hw === undefined) return;
    this.onStatus({ phase: 'syncing', at: null });
    const state = await this.local.state();
    const before = JSON.stringify(state);
    await this.pullFolders(state);
    await this.pushFolders(state);
    await this.pullNotes(state);
    await this.pushNotes(state);
    await this.syncHandwriting(state);
    if (JSON.stringify(state) !== before) await this.local.setState(state);
    this.onStatus({ phase: 'synced', at: Date.now() });
  }

  // ── Folders: the newest change wins ──────────────────────────────────────────

  private async pullFolders(state: SyncState): Promise<void> {
    const here = new Map((await this.local.listFolders()).map((f) => [f.id, f]));
    for (const d of this.folders ?? []) {
      const seen = state.folders[d.id];
      const mine = here.get(d.id);
      if (d.gone) {
        if (mine) await this.local.deleteFolder(d.id);
        delete state.folders[d.id];
        continue;
      }
      const theirs = folderKey(d);
      if (seen === theirs) continue;
      // Renamed on both sides: this device's name is sent next.
      if (mine && seen !== undefined && folderKey(mine) !== seen) continue;
      await this.local.putFolder({ id: d.id, name: d.name, createdAt: d.createdAt });
      state.folders[d.id] = theirs;
    }
  }

  private async pushFolders(state: SyncState): Promise<void> {
    const here = await this.local.listFolders();
    for (const f of here) {
      const key = folderKey(f);
      if (state.folders[f.id] === key) continue;
      await this.remote.putFolder({ id: f.id, name: f.name, createdAt: f.createdAt });
      state.folders[f.id] = key;
    }
    const ids = new Set(here.map((f) => f.id));
    for (const id of Object.keys(state.folders)) {
      if (ids.has(id)) continue;
      await this.remote.putFolder({ id, name: '', createdAt: 0, gone: true });
      delete state.folders[id];
    }
  }

  // ── Notes ────────────────────────────────────────────────────────────────────

  private dirty(n: NoteMeta, state: SyncState): boolean {
    const seen = state.notes[n.id];
    return !seen || n.updatedAt !== seen.updatedAt || noteKey(n) !== seen.key;
  }

  private async pullNotes(state: SyncState): Promise<void> {
    const here = new Map((await this.local.listNotes()).map((n) => [n.id, n]));
    for (const d of this.notes ?? []) {
      const seen = state.notes[d.id];
      const mine = here.get(d.id);
      if (d.gone) {
        if (mine) await this.local.deleteNote(d.id);
        delete state.notes[d.id];
        continue;
      }
      if (seen && d.rev <= seen.rev) continue;
      if (!mine || !this.dirty(mine, state)) {
        await this.download(d, mine, state);
        continue;
      }
      // The same note on both sides before they ever synced, and alike: nothing to do.
      if (!seen && mine.updatedAt === d.updatedAt && noteKey(mine) === noteKey(d)) {
        state.notes[d.id] = { rev: d.rev, updatedAt: d.updatedAt, key: noteKey(mine), data: d.data };
        continue;
      }
      // Changed on both: keep both. The one saved last stays as the note; an open note
      // always stays, as it is being written in.
      if (this.open?.id !== d.id && d.updatedAt > mine.updatedAt) {
        await this.keepCopy(mine, await this.local.elements(mine.id), this.device);
        await this.download(d, mine, state);
      } else {
        const theirs = d.data ? await this.contents(d.data) : [];
        await this.keepCopy(this.metaOf(d, null), theirs, d.by);
        // This device's version goes over the account's on the way out.
        state.notes[d.id] = { rev: d.rev, updatedAt: -1, key: '', data: d.data };
      }
    }
  }

  private async pushNotes(state: SyncState): Promise<void> {
    const here = await this.local.listNotes();
    for (const n of here) {
      if (!this.dirty(n, state)) continue;
      const seen = state.notes[n.id];
      const contentsChanged = !seen || n.updatedAt !== seen.updatedAt || !seen.data;
      const elements = contentsChanged ? await this.local.elements(n.id) : null;
      if (elements) await this.sendAssets(elements, state);
      const doc = await this.remote.putNote(this.upload(n), elements, seen?.rev ?? 0);
      // Another device got there first: the next pass brings it in and keeps both.
      if (!doc) continue;
      state.notes[n.id] = { rev: doc.rev, updatedAt: n.updatedAt, key: noteKey(n), data: doc.data };
    }
    // Deleted for good here (the trash emptied): it goes from every device.
    const ids = new Set(here.map((n) => n.id));
    for (const id of Object.keys(state.notes)) {
      if (ids.has(id)) continue;
      await this.remote.forgetNote(id);
      delete state.notes[id];
    }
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

  /** Bring a note in from the account, and into the editor if it is open there. */
  private async download(d: NoteDoc, mine: NoteMeta | undefined, state: SyncState): Promise<void> {
    const meta = this.metaOf(d, mine);
    const seen = state.notes[d.id];
    let elements: SceneElement[] | undefined;
    if (d.data && (d.data !== seen?.data || !mine)) elements = await this.contents(d.data);
    const open = this.open?.id === d.id ? this.open : null;
    const before = elements && open ? await this.local.elements(d.id) : null;
    await this.local.saveNote(meta, elements);
    if (open) open.apply(meta, elements ?? null, before);
    state.notes[d.id] = { rev: d.rev, updatedAt: d.updatedAt, key: noteKey(meta), data: d.data };
  }

  /** A version of a note kept as a note of its own, named for the device it came from. */
  private async keepCopy(meta: NoteMeta, elements: SceneElement[], from: string): Promise<void> {
    await this.local.saveNote(
      { ...meta, id: newId(), title: `${meta.title} (from your ${from})`, createdAt: Date.now() },
      elements,
    );
  }

  /** A note's contents from the account, with the pictures it shows. */
  private async contents(path: string): Promise<SceneElement[]> {
    const elements = await this.remote.getContents(path);
    for (const id of assetIdsIn(elements)) {
      if (await this.local.getAsset(id)) continue;
      const blob = await this.remote.getAsset(id);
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
        await this.remote.putAsset(id, blob);
      }
      known.add(id);
      state.assets.push(id);
    }
  }

  // ── Handwriting: the newest wins ─────────────────────────────────────────────

  private async syncHandwriting(state: SyncState): Promise<void> {
    const mine: Handwriting | null = await this.local.handwriting();
    const keyOf = (h: Handwriting | null) => (h && Object.keys(h.glyphs).length ? fingerprint(stable(h)) : null);
    const myKey = keyOf(mine);
    const theirKey = this.hw?.key ?? null;
    const seen = state.handwriting ?? {};
    const changedHere = myKey !== null && myKey !== seen.mine;
    const changedThere = theirKey !== null && theirKey !== seen.theirs;
    if (changedThere && !changedHere && this.hw) {
      const h = await this.remote.getHandwriting(this.hw);
      if (h) {
        await this.local.setHandwriting(h);
        state.handwriting = { mine: keyOf(await this.local.handwriting()) ?? undefined, theirs: theirKey };
      }
    } else if (changedHere && mine && myKey) {
      await this.remote.putHandwriting(mine, myKey, Date.now());
      state.handwriting = { mine: myKey, theirs: myKey };
    }
  }
}
