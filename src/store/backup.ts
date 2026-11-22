import { newId, type SceneElement } from '../engine/types';
import {
  createFolder,
  dropThumb,
  getAsset,
  listFolders,
  listNotes,
  loadNote,
  putAsset,
  saveNote,
  type Folder,
  type NoteMeta,
} from './db';
import { loadHandwriting, saveHandwriting, type Handwriting } from '@/lib/storage/handwriting';

/**
 * A backup is one JSON file: notes with their ink, the folders they sit in, and every
 * picture they show (as base64). A single exported note is the same file with one note.
 */
export interface BackupFile {
  app: 'glassnote';
  version: 1;
  /** One note shared, the whole library, or notes handed to another device. */
  kind: 'note' | 'library' | 'handoff';
  exportedAt: number;
  folders: Folder[];
  notes: { meta: NoteMeta; elements: SceneElement[] }[];
  assets: Record<string, { type: string; data: string }>;
  /** The person's own letters for Write as letters; whole-library backups only. */
  handwriting?: Handwriting;
}

export const BACKUP_EXTENSION = 'glassnote.json';

async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function fromBase64(data: string, type: string): Blob {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

/** Gather notes into a backup. With no ids, the whole library. */
export async function buildBackup(noteIds?: string[]): Promise<BackupFile> {
  const metas = await listNotes();
  const wanted = noteIds ? metas.filter((m) => noteIds.includes(m.id)) : metas;
  const notes: BackupFile['notes'] = [];
  const assets: BackupFile['assets'] = {};

  for (const meta of wanted) {
    const loaded = await loadNote(meta.id);
    if (!loaded) continue;
    notes.push({ meta: loaded.meta, elements: loaded.elements });
    for (const el of loaded.elements) {
      if (el.type !== 'image' || assets[el.assetId]) continue;
      const blob = await getAsset(el.assetId);
      if (blob) assets[el.assetId] = { type: blob.type, data: await toBase64(blob) };
    }
  }

  const used = new Set(notes.map((n) => n.meta.folderId));
  const folders = (await listFolders()).filter((f) => !noteIds || used.has(f.id));
  const handwriting = noteIds ? null : await loadHandwriting();
  return {
    app: 'glassnote',
    version: 1,
    kind: noteIds ? 'note' : 'library',
    exportedAt: Date.now(),
    folders,
    notes,
    assets,
    ...(handwriting ? { handwriting } : {}),
  };
}

export async function backupBlob(noteIds?: string[]): Promise<Blob> {
  return new Blob([JSON.stringify(await buildBackup(noteIds))], { type: 'application/json' });
}

/** Read a backup file, refusing anything that is not one. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('This file is not a Glassnote backup.');
  }
  const file = data as Partial<BackupFile> | null;
  if (!file || file.app !== 'glassnote' || !Array.isArray(file.notes)) {
    throw new Error('This file is not a Glassnote backup.');
  }
  if (file.version !== 1) {
    throw new Error('This backup was made by a newer version of the app.');
  }
  for (const n of file.notes) {
    if (!n?.meta?.id || typeof n.meta.title !== 'string' || !Array.isArray(n.elements)) {
      throw new Error('This backup is damaged and cannot be read.');
    }
  }
  return {
    ...(file as BackupFile),
    folders: Array.isArray(file.folders) ? file.folders : [],
    assets: file.assets ?? {},
  };
}

export interface ImportResult {
  /** Notes that were not here before. */
  added: number;
  /** Notes replaced by a newer copy from the file. */
  updated: number;
  /** Notes left alone because the copy here is the same or newer. */
  kept: number;
}

/**
 * Bring a backup's notes into the library. Nothing here is ever lost: a note that already
 * exists is replaced only by a newer copy of itself, and a single shared note that is
 * already here arrives as a separate copy.
 */
/**
 * Bring a backup's pictures and folders in first: pictures by id (ids are random, so the
 * same id is the same picture), folders by id and then by name, so a second restore never
 * doubles them. Returns each of the file's folder ids as the folder it became here.
 */
export async function importAssetsAndFolders(file: BackupFile): Promise<Map<string, string>> {
  for (const [id, asset] of Object.entries(file.assets)) {
    if (!(await getAsset(id))) await putAsset(id, fromBase64(asset.data, asset.type));
  }
  const mine = await listFolders();
  const folderFor = new Map<string, string>();
  for (const f of file.folders) {
    const same = mine.find((m) => m.id === f.id) ?? mine.find((m) => m.name === f.name);
    if (same) {
      folderFor.set(f.id, same.id);
    } else {
      const made = await createFolder(f.name);
      mine.push(made);
      folderFor.set(f.id, made.id);
    }
  }
  return folderFor;
}

export async function importBackup(file: BackupFile): Promise<ImportResult> {
  const result: ImportResult = { added: 0, updated: 0, kept: 0 };
  const folderFor = await importAssetsAndFolders(file);

  const existing = new Map((await listNotes()).map((n) => [n.id, n]));
  for (const note of file.notes) {
    const { deletedAt: _dropped, ...clean } = note.meta;
    const meta: NoteMeta = {
      ...clean,
      folderId: (note.meta.folderId && folderFor.get(note.meta.folderId)) || null,
      pinned: note.meta.pinned ?? false,
    };
    const here = existing.get(meta.id);
    if (!here) {
      await saveNote(meta, note.elements);
      result.added++;
    } else if (file.kind === 'note') {
      await saveNote({ ...meta, id: newId(), pinned: false }, note.elements);
      result.added++;
    } else if (meta.updatedAt > here.updatedAt) {
      await saveNote(meta, note.elements);
      await dropThumb(meta.id);
      result.updated++;
    } else {
      result.kept++;
    }
  }
  // Handwriting comes back only to a device that has none, so it never replaces newer.
  if (file.handwriting && !(await loadHandwriting())) await saveHandwriting(file.handwriting);
  return result;
}

/** Read a note or backup file someone picked and bring its notes into the library. */
export async function importNoteFile(file: Blob): Promise<ImportResult> {
  return importBackup(parseBackup(await file.text()));
}

/** A sentence for the person about what an import did. */
export function describeImport(r: ImportResult): string {
  const count = (k: number) => (k === 1 ? '1 note' : `${k} notes`);
  const parts: string[] = [];
  if (r.added) parts.push(`${count(r.added)} added`);
  if (r.updated) parts.push(`${count(r.updated)} updated`);
  if (r.kept) parts.push(`${count(r.kept)} already up to date`);
  return parts.length ? parts.join(', ') : 'The file held no notes';
}
