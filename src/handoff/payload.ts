/**
 * What a handoff carries and how it lands: chosen notes packed like a backup, then
 * merged so nothing is ever lost when a note was changed on both devices.
 */

import { buildBackup, importAssetsAndFolders, parseBackup, type BackupFile } from '../store/backup';
import { dropThumb, getPref, listNotes, loadNote, saveNote, setPref, type NoteMeta } from '../store/db';
import { newId } from '../engine/types';

/** What happens to one arriving note. */
export type MergeChoice = 'add' | 'replace' | 'keep' | 'both';

/**
 * How an arriving note lands, given the copy here (if any) and when the two devices last
 * agreed on it (the note's time at the last handoff, if there was one).
 * - Not here: added.
 * - The same: kept.
 * - Only the arriving copy changed since: it replaces this one.
 * - Only this copy changed since: this one is kept.
 * - Both changed (or no handoff to tell by): both are kept.
 */
export function mergeChoice(here: { updatedAt: number } | undefined, incoming: { updatedAt: number }, agreed: number | undefined): MergeChoice {
  if (!here) return 'add';
  if (here.updatedAt === incoming.updatedAt) return 'keep';
  const hereChanged = agreed === undefined || here.updatedAt > agreed;
  const incomingChanged = agreed === undefined || incoming.updatedAt > agreed;
  if (incomingChanged && !hereChanged) return 'replace';
  if (!incomingChanged) return 'keep';
  return 'both';
}

/** When each note was last handed between devices: its time then, by note id. */
const AGREED = 'handoff.agreed';

export async function agreedTimes(): Promise<Record<string, number>> {
  return (await getPref<Record<string, number>>(AGREED)) ?? {};
}

export async function rememberAgreed(times: Record<string, number>): Promise<void> {
  await setPref(AGREED, { ...(await agreedTimes()), ...times });
}

/** The chosen notes, with their pictures and folders, ready to send. */
export async function packNotes(ids: string[]): Promise<BackupFile> {
  return { ...(await buildBackup(ids)), kind: 'handoff' };
}

export function payloadBytes(file: BackupFile): Uint8Array {
  return new TextEncoder().encode(JSON.stringify(file));
}

export function payloadFrom(bytes: Uint8Array): BackupFile {
  const file = parseBackup(new TextDecoder().decode(bytes));
  if (file.kind !== 'handoff') throw new Error('That was not sent from Glassnote on another device.');
  return file;
}

/** What device this is, for naming a kept copy: "from this phone". */
export function deviceName(): string {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet';
  if (/Android|iPhone|Mobile/i.test(ua)) return 'phone';
  return 'computer';
}

export interface HandoffResult {
  added: number;
  updated: number;
  kept: number;
  /** Notes changed on both devices: the arriving one is the note, this one is kept beside it. */
  both: number;
  /** The notes as they now are, by id, to remember as agreed. */
  agreed: Record<string, number>;
}

/** Bring handed-over notes in, merging each with any copy here. */
export async function applyHandoff(file: BackupFile, agreed: Record<string, number>, device = deviceName()): Promise<HandoffResult> {
  const folderFor = await importAssetsAndFolders(file);
  const here = new Map((await listNotes()).map((n) => [n.id, n]));
  const result: HandoffResult = { added: 0, updated: 0, kept: 0, both: 0, agreed: {} };
  for (const note of file.notes) {
    const { deletedAt: _gone, ...clean } = note.meta;
    const meta: NoteMeta = {
      ...clean,
      folderId: (note.meta.folderId && folderFor.get(note.meta.folderId)) || null,
      pinned: note.meta.pinned ?? false,
    };
    const mine = here.get(meta.id);
    const choice = mergeChoice(mine, meta, agreed[meta.id]);
    if (choice === 'add') {
      await saveNote(meta, note.elements);
      result.added++;
    } else if (choice === 'replace') {
      await saveNote(meta, note.elements);
      await dropThumb(meta.id);
      result.updated++;
    } else if (choice === 'both') {
      // This device's version is kept as a note of its own, beside the arriving one.
      const local = await loadNote(meta.id);
      if (local) {
        await saveNote({ ...local.meta, id: newId(), pinned: false, title: `${local.meta.title} (from this ${device})` }, local.elements);
      }
      await saveNote(meta, note.elements);
      await dropThumb(meta.id);
      result.both++;
    } else {
      result.kept++;
    }
    // What both devices now hold in common is the version that was sent.
    result.agreed[meta.id] = meta.updatedAt;
  }
  return result;
}

/** A sentence about what arrived. */
export function describeHandoff(r: Pick<HandoffResult, 'added' | 'updated' | 'kept' | 'both'>): string {
  const count = (k: number) => (k === 1 ? '1 note' : `${k} notes`);
  const parts: string[] = [];
  if (r.added) parts.push(`${count(r.added)} added`);
  if (r.updated) parts.push(`${count(r.updated)} updated`);
  if (r.both) parts.push(`${count(r.both)} changed on both devices: both versions kept`);
  if (r.kept) parts.push(`${count(r.kept)} already up to date`);
  return parts.length ? parts.join(', ') : 'Nothing arrived';
}
