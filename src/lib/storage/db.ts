import { defaultSetup, headerDate, type PageSetup } from '@/engine/pageSetup';
import { layOntoPages } from '@/engine/pageConvert';
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { AUTO_INK, defaultPaper } from '@/engine/pens';
import { newId, type Paper, type PaperPattern, type SceneElement } from '@/engine/types';
import type { Camera } from '@/engine/viewport';

export interface NoteMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  paper: Paper;
  camera: Camera;
  /** The folder the note is filed in, or null when it is loose. */
  folderId: string | null;
  pinned: boolean;
  /** Set while the note is deleted but can still be brought back. */
  deletedAt?: number;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface LoadedNote {
  meta: NoteMeta;
  elements: SceneElement[];
}

export const DEFAULT_TITLE = 'Untitled';

interface Schema extends DBSchema {
  /** Small records, cheap to list for the library. */
  notes: { key: string; value: NoteMeta; indexes: { updatedAt: number } };
  /** The ink itself, loaded only when a note is opened. */
  noteData: { key: string; value: { id: string; elements: SceneElement[] } };
  /** Images and PDFs, stored once and referenced by id. */
  assets: { key: string; value: { id: string; blob: Blob } };
  folders: { key: string; value: Folder };
  /** A small picture of each note for the library, keyed by note id. */
  thumbs: { key: string; value: { id: string; blob: Blob } };
  /** Small things kept for the person rather than for a note, such as their handwriting. */
  prefs: { key: string; value: { key: string; value: unknown } };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('glassnote', 4, {
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore('notes', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
        d.createObjectStore('noteData', { keyPath: 'id' });
        d.createObjectStore('assets', { keyPath: 'id' });
      }
      if (oldVersion < 2) {
        d.createObjectStore('folders', { keyPath: 'id' });
        d.createObjectStore('thumbs', { keyPath: 'id' });
      }
      // Checked by name: an early test build reached version 3 without this store.
      if (!d.objectStoreNames.contains('prefs')) d.createObjectStore('prefs', { keyPath: 'key' });
    },
    // A newer version of the app opened elsewhere needs this connection out of its way.
    blocking() {
      void dbPromise?.then((open) => open.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}

/* ── Changes ─────────────────────────────────────────────────────────────── */

type StorageChange = 'notes' | 'folders' | 'prefs';
const changeListeners = new Set<(what: StorageChange, key?: string) => void>();

/**
 * Hear about every change to the stored notes, folders or preferences, made here or by
 * syncing: the library redraws, and the account's syncer sends what changed. A changed
 * preference comes with its key.
 */
export function onStorageChange(fn: (what: StorageChange, key?: string) => void): () => void {
  changeListeners.add(fn);
  return () => changeListeners.delete(fn);
}

/** Notes were changed by another window of the app on this device. */
export const changedElsewhere = (): void => changed('notes');

function changed(what: StorageChange, key?: string): void {
  for (const fn of changeListeners) fn(what, key);
}

export async function getPref<T>(key: string): Promise<T | null> {
  const row = await (await db()).get('prefs', key);
  return row ? (row.value as T) : null;
}

export async function setPref(key: string, value: unknown): Promise<void> {
  await (await db()).put('prefs', { key, value });
  changed('prefs', key);
}

/** Forget preferences: these, or every one whose key starts with `prefix`. */
export async function dropPrefs(which: string[] | { prefix: string }): Promise<void> {
  const tx = (await db()).transaction('prefs', 'readwrite');
  const keys = Array.isArray(which)
    ? which
    : await tx.store.getAllKeys(IDBKeyRange.bound(which.prefix, `${which.prefix}\uffff`));
  for (const key of keys) void tx.store.delete(key);
  await tx.done;
  for (const key of keys) changed('prefs', key);
}

/** Notes written before folders and pins existed lack those fields. */
function normalise(meta: NoteMeta): NoteMeta {
  return { ...meta, folderId: meta.folderId ?? null, pinned: meta.pinned ?? false };
}

/** Every note that is not deleted, most recently edited first. */
export async function listNotes(): Promise<NoteMeta[]> {
  const all = await (await db()).getAllFromIndex('notes', 'updatedAt');
  return all
    .filter((n) => n.deletedAt === undefined)
    .map(normalise)
    .reverse();
}

/** Every stored note, those in the trash included, for syncing. */
export async function listAllNotes(): Promise<NoteMeta[]> {
  return (await (await db()).getAll('notes')).map(normalise);
}

/** A note's ink and contents as stored, in the trash or not. */
export async function loadElements(id: string): Promise<SceneElement[]> {
  return (await (await db()).get('noteData', id))?.elements ?? [];
}

/** A new, empty note that has not been written to storage. */
export function blankNote(
  title = DEFAULT_TITLE,
  folderId: string | null = null,
  pages?: Partial<PageSetup> & { pattern?: PaperPattern },
): LoadedNote {
  const now = Date.now();
  const base = defaultPaper();
  const { pattern, ...setup } = pages ?? {};
  const meta: NoteMeta = {
    id: newId(),
    title,
    createdAt: now,
    updatedAt: now,
    // Class mode starts on ruled school paper.
    paper: pages
      ? {
          ...base,
          pattern: pattern ?? 'ruled',
          pages: { ...defaultSetup(), ...setup, headers: [{ date: headerDate() }] },
        }
      : base,
    camera: { x: 0, y: 0, zoom: 1 },
    folderId,
    pinned: false,
  };
  return { meta, elements: [] };
}

export async function createNote(
  title = DEFAULT_TITLE,
  folderId: string | null = null,
  pages?: Partial<PageSetup> & { pattern?: PaperPattern },
): Promise<LoadedNote> {
  const note = blankNote(title, folderId, pages);
  await saveNote(note.meta, []);
  return note;
}

export async function loadNote(id: string): Promise<LoadedNote | null> {
  const d = await db();
  const meta = await d.get('notes', id);
  if (!meta || meta.deletedAt !== undefined) return null;
  const data = await d.get('noteData', id);
  // Notes from the first build stored black ink as a fixed colour; treat it as paper-contrast ink.
  const elements = (data?.elements ?? []).map((el) =>
    el.type === 'stroke' && el.color === '#1b1b1f' ? { ...el, color: AUTO_INK } : el,
  );
  return { meta: normalise(meta), elements };
}

/** Write a note's metadata and, when given, its elements in one transaction. */
export async function saveNote(meta: NoteMeta, elements?: SceneElement[]): Promise<void> {
  const tx = (await db()).transaction(['notes', 'noteData'], 'readwrite');
  void tx.objectStore('notes').put(meta);
  if (elements) void tx.objectStore('noteData').put({ id: meta.id, elements });
  await tx.done;
  changed('notes');
}

/**
 * Write a note only if the copy here is still the one last looked at: its time of change
 * then, or null when it was not here. False, and nothing written, when it changed since.
 */
export async function replaceNote(meta: NoteMeta, elements: SceneElement[] | undefined, was: number | null) {
  const tx = (await db()).transaction(['notes', 'noteData'], 'readwrite');
  const now = await tx.objectStore('notes').get(meta.id);
  if ((now?.updatedAt ?? null) !== was) {
    await tx.done;
    return false;
  }
  void tx.objectStore('notes').put(meta);
  if (elements) void tx.objectStore('noteData').put({ id: meta.id, elements });
  await tx.done;
  changed('notes');
  return true;
}

/** Change a few fields of a stored note (title, folder, pin) without touching the rest. */
export async function updateNote(id: string, patch: Partial<Omit<NoteMeta, 'id'>>): Promise<NoteMeta | null> {
  const tx = (await db()).transaction('notes', 'readwrite');
  const meta = await tx.store.get(id);
  if (!meta) return null;
  const next = normalise({ ...meta, ...patch });
  await tx.store.put(next);
  await tx.done;
  changed('notes');
  return next;
}

/** Remove a note and everything stored for it, at once and for good. */
export async function deleteNote(id: string): Promise<void> {
  const d = await db();
  const data = await d.get('noteData', id);
  const tx = d.transaction(['notes', 'noteData', 'thumbs'], 'readwrite');
  void tx.objectStore('notes').delete(id);
  void tx.objectStore('noteData').delete(id);
  void tx.objectStore('thumbs').delete(id);
  await tx.done;
  await dropUnusedAssets(assetIdsIn(data?.elements ?? []));
  changed('notes');
}

/** Delete a note in a way that can be undone until the bin is emptied. */
export async function trashNote(id: string): Promise<void> {
  await updateNote(id, { deletedAt: Date.now() });
}

export async function restoreNote(id: string): Promise<void> {
  const tx = (await db()).transaction('notes', 'readwrite');
  const meta = await tx.store.get(id);
  if (meta) {
    delete meta.deletedAt;
    await tx.store.put(meta);
  }
  await tx.done;
  changed('notes');
}

/** Remove for good every note that was deleted and not brought back. */
export async function emptyTrash(): Promise<void> {
  const all = await (await db()).getAll('notes');
  for (const n of all) if (n.deletedAt !== undefined) await deleteNote(n.id);
}

/** A copy of a note with its ink, paper and thumbnail, placed next to the original. */
export async function duplicateNote(id: string): Promise<NoteMeta | null> {
  const d = await db();
  const source = await loadNote(id);
  if (!source) return null;
  const now = Date.now();
  const meta: NoteMeta = {
    ...source.meta,
    id: newId(),
    title: `${source.meta.title} copy`,
    createdAt: now,
    updatedAt: now,
    pinned: false,
  };
  // Elements are stored as plain data, so the copy can share them; pictures are shared by id.
  await saveNote(meta, source.elements);
  const thumb = await d.get('thumbs', id);
  if (thumb) await d.put('thumbs', { id: meta.id, blob: thumb.blob });
  return meta;
}

/**
 * A copy of a note as the other kind: a canvas laid out onto pages, or pages poured onto
 * an endless canvas. The original is left as it is.
 */
export async function copyNoteAs(
  id: string,
  kind: 'pages' | 'canvas',
  pages?: Partial<PageSetup> & { pattern?: PaperPattern },
): Promise<NoteMeta | null> {
  const source = await loadNote(id);
  if (!source) return null;
  const now = Date.now();
  let paper: Paper;
  let elements = source.elements;
  if (kind === 'pages') {
    const { pattern, ...rest } = pages ?? {};
    const setup: PageSetup = { ...defaultSetup(), ...rest, headers: [{ date: headerDate() }] };
    const laid = layOntoPages(source.elements, setup);
    elements = laid.elements;
    paper = {
      ...source.meta.paper,
      pattern: pattern ?? source.meta.paper.pattern,
      pages: { ...setup, minPages: laid.pages },
    };
  } else {
    const { pages: _pages, ...plain } = source.meta.paper;
    paper = plain;
  }
  const meta: NoteMeta = {
    ...source.meta,
    id: newId(),
    title: `${source.meta.title} (${kind === 'pages' ? 'pages' : 'canvas'})`,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    paper,
    camera: { x: 0, y: 0, zoom: 1 },
  };
  await saveNote(meta, elements);
  return meta;
}

/** The pictures a note shows, by id. */
export function assetIdsIn(elements: readonly SceneElement[]): Set<string> {
  const ids = new Set<string>();
  for (const el of elements) if (el.type === 'image') ids.add(el.assetId);
  return ids;
}

/** Delete the given pictures unless some other note still shows them. */
async function dropUnusedAssets(candidates: Set<string>): Promise<void> {
  if (candidates.size === 0) return;
  const d = await db();
  let cursor = await d.transaction('noteData').store.openCursor();
  while (cursor && candidates.size > 0) {
    for (const used of assetIdsIn(cursor.value.elements)) candidates.delete(used);
    cursor = await cursor.continue();
  }
  for (const id of candidates) await d.delete('assets', id);
}

/* ── Folders ─────────────────────────────────────────────────────────────── */

export async function listFolders(): Promise<Folder[]> {
  const all = await (await db()).getAll('folders');
  return all.sort((a, b) => a.createdAt - b.createdAt);
}

export async function createFolder(name: string): Promise<Folder> {
  const folder: Folder = { id: newId(), name, createdAt: Date.now() };
  await (await db()).put('folders', folder);
  changed('folders');
  return folder;
}

export async function renameFolder(id: string, name: string): Promise<void> {
  const tx = (await db()).transaction('folders', 'readwrite');
  const folder = await tx.store.get(id);
  if (folder) await tx.store.put({ ...folder, name });
  await tx.done;
  changed('folders');
}

/** Remove a folder. Its notes are kept and become loose. */
export async function deleteFolder(id: string): Promise<void> {
  const tx = (await db()).transaction(['folders', 'notes'], 'readwrite');
  void tx.objectStore('folders').delete(id);
  let cursor = await tx.objectStore('notes').openCursor();
  while (cursor) {
    if (cursor.value.folderId === id) await cursor.update({ ...cursor.value, folderId: null });
    cursor = await cursor.continue();
  }
  await tx.done;
  changed('folders');
  changed('notes');
}

/** Put a folder as it is elsewhere (from syncing), or add it. */
export async function putFolder(folder: Folder): Promise<void> {
  await (await db()).put('folders', folder);
  changed('folders');
}

/* ── Thumbnails ──────────────────────────────────────────────────────────── */

export async function putThumb(id: string, blob: Blob): Promise<void> {
  await (await db()).put('thumbs', { id, blob });
}

/** Forget a note's picture, so the library draws a fresh one. */
export async function dropThumb(id: string): Promise<void> {
  await (await db()).delete('thumbs', id);
}

/** Every stored thumbnail, by note id. */
export async function listThumbs(): Promise<Map<string, Blob>> {
  const all = await (await db()).getAll('thumbs');
  return new Map(all.map((t) => [t.id, t.blob]));
}

/* ── Start-up ────────────────────────────────────────────────────────────── */

let starting: Promise<LoadedNote | null> | null = null;

/**
 * What to show first: the note that was open last time, a fresh note on the very first
 * run, or nothing, meaning the library. Calls that overlap share one answer, so starting
 * up twice at once can never create two first notes.
 */
export function startUp(resumeId: string | null): Promise<LoadedNote | null> {
  starting ??= (async () => {
    await emptyTrash();
    if (resumeId) {
      const loaded = await loadNote(resumeId);
      if (loaded) return loaded;
    }
    const notes = await listNotes();
    return notes.length === 0 ? createNote() : null;
  })().finally(() => {
    starting = null;
  });
  return starting;
}

/* ── Assets ──────────────────────────────────────────────────────────────── */

/** Store a picture (or later a PDF) once; elements refer to it by id. */
export async function putAsset(id: string, blob: Blob): Promise<void> {
  await (await db()).put('assets', { id, blob });
}

export async function getAsset(id: string): Promise<Blob | null> {
  return (await (await db()).get('assets', id))?.blob ?? null;
}

/** Let a picture go, e.g. one only borrowed for a live board that is not kept. */
export async function deleteAsset(id: string): Promise<void> {
  await (await db()).delete('assets', id);
}

/** Ask the browser not to evict our data under storage pressure (needs HTTPS; harmless otherwise). */
export function requestPersistence(): void {
  void navigator.storage?.persist?.().catch(() => undefined);
}
