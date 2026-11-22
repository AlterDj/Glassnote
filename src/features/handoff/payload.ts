/**
 * What a handoff carries and how it lands: chosen notes packed like a backup, then
 * merged so nothing is ever lost when a note was changed on both devices.
 */

import { buildBackup, importAssetsAndFolders, parseBackup, type BackupFile } from '@/lib/storage/backup';
import { dropThumb, getPref, listNotes, loadNote, saveNote, setPref, type NoteMeta } from '@/lib/storage/db';
import { newId, type Bounds, type SceneElement } from '@/engine/types';
import { boundsOf } from '@/engine/geometry';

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
export function mergeChoice(
  here: { updatedAt: number } | undefined,
  incoming: { updatedAt: number },
  agreed: number | undefined,
): MergeChoice {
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

/** Where another device changed a note, kept until looked at and cleared. */
export interface ChangeMarks {
  /** The device the change came from: phone, tablet or computer. */
  from: string;
  at: number;
  /** Areas with new or changed writing, shapes or notes. */
  changed: Bounds[];
  /** Areas where something was taken away. */
  removed: Bounds[];
}

const CHANGES = 'handoff.changes';
/** At most this many marks per note: nearby ones are joined until they fit. */
const MAX_MARKS = 20;

function near(a: Bounds, b: Bounds, gap: number): boolean {
  return a.minX - gap <= b.maxX && b.minX - gap <= a.maxX && a.minY - gap <= b.maxY && b.minY - gap <= a.maxY;
}

const union = (a: Bounds, b: Bounds): Bounds => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY),
});

/**
 * Areas joined where they touch or sit close, so a line of handwriting is one mark,
 * not one per word; read top to bottom, left to right.
 */
export function joinAreas(areas: Bounds[], gap = 24, max = MAX_MARKS): Bounds[] {
  let out = areas.filter((b) => Number.isFinite(b.minX) && Number.isFinite(b.maxY));
  for (let g = gap; ; g *= 2) {
    let merged = true;
    while (merged) {
      merged = false;
      for (let i = 0; i < out.length && !merged; i++) {
        for (let j = i + 1; j < out.length; j++) {
          if (near(out[i], out[j], g)) {
            out = [...out.slice(0, i), union(out[i], out[j]), ...out.slice(i + 1, j), ...out.slice(j + 1)];
            merged = true;
            break;
          }
        }
      }
    }
    if (out.length <= max) break;
  }
  return out.sort((a, b) => a.minY - b.minY || a.minX - b.minX);
}

/** What differs between this device's copy of a note and the one arriving, by element. */
export function changedAreas(before: SceneElement[], after: SceneElement[]): { changed: Bounds[]; removed: Bounds[] } {
  const old = new Map(before.map((el) => [el.id, el]));
  const kept = new Set<string>();
  const changed: Bounds[] = [];
  for (const el of after) {
    const was = old.get(el.id);
    kept.add(el.id);
    if (was && JSON.stringify(was) === JSON.stringify(el)) continue;
    changed.push(boundsOf(el));
  }
  const removed = before.filter((el) => !kept.has(el.id)).map(boundsOf);
  return { changed: joinAreas(changed), removed: joinAreas(removed) };
}

export async function changeMarks(): Promise<Record<string, ChangeMarks>> {
  return (await getPref<Record<string, ChangeMarks>>(CHANGES)) ?? {};
}

export async function marksFor(noteId: string): Promise<ChangeMarks | null> {
  return (await changeMarks())[noteId] ?? null;
}

/** Forget the marks on these notes: looked at, or handed on again. */
export async function clearMarks(noteIds: string[]): Promise<void> {
  const all = await changeMarks();
  if (!noteIds.some((id) => id in all)) return;
  for (const id of noteIds) delete all[id];
  await setPref(CHANGES, all);
}

async function keepMarks(marks: Record<string, ChangeMarks>): Promise<void> {
  if (Object.keys(marks).length) await setPref(CHANGES, { ...(await changeMarks()), ...marks });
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

/**
 * Bring handed-over notes in, merging each with any copy here. Where an arriving note
 * replaces this device's copy, what it changed is marked, from the device `from`.
 */
export async function applyHandoff(
  file: BackupFile,
  agreed: Record<string, number>,
  device = deviceName(),
  from = 'other device',
): Promise<HandoffResult> {
  const marks: Record<string, ChangeMarks> = {};
  const mark = (id: string, before: SceneElement[], after: SceneElement[]) => {
    const { changed, removed } = changedAreas(before, after);
    if (changed.length || removed.length) marks[id] = { from, at: Date.now(), changed, removed };
  };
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
      const local = await loadNote(meta.id);
      if (local) mark(meta.id, local.elements, note.elements);
      await saveNote(meta, note.elements);
      await dropThumb(meta.id);
      result.updated++;
    } else if (choice === 'both') {
      // This device's version is kept as a note of its own, beside the arriving one.
      const local = await loadNote(meta.id);
      if (local) {
        await saveNote(
          { ...local.meta, id: newId(), pinned: false, title: `${local.meta.title} (from this ${device})` },
          local.elements,
        );
        mark(meta.id, local.elements, note.elements);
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
  await keepMarks(marks);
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
