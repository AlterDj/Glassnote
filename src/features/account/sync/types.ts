import type { SceneElement } from '@/engine/types';
import type { Folder, NoteMeta } from '@/lib/storage/db';
import type { Handwriting } from '@/lib/storage/handwriting';

/**
 * What syncing works with: the account's copy in the cloud (`Remote`), and this device's
 * own storage (`Local`). The syncer only talks to these two, so it can be tried against
 * stand-ins in tests.
 */

/** A note in the account: its details, which upload it is, and where its contents are. */
export interface NoteDoc {
  id: string;
  /** Goes up by one with every upload. */
  rev: number;
  title: string;
  folderId: string | null;
  pinned: boolean;
  paper: NoteMeta['paper'];
  createdAt: number;
  updatedAt: number;
  deletedAt?: number | null;
  /** Deleted for good: it goes from every device. */
  gone?: boolean;
  /** What kind of device uploaded it ('phone', 'tablet', 'computer'), for naming kept copies. */
  by: string;
  /** Where its contents are kept. */
  data?: string;
}

/** The note's details as sent: everything but what the cloud fills in. */
export type NoteUpload = Omit<NoteDoc, 'rev' | 'data'>;

export interface FolderDoc {
  id: string;
  name: string;
  createdAt: number;
  gone?: boolean;
}

export interface HandwritingDoc {
  updatedAt: number;
  /** A fingerprint of the letters, to tell whether they changed. */
  key: string;
  data: string;
}

export interface Remote {
  /** Hear about the account's notes, folders and handwriting, now and whenever they change. */
  watch(
    onNotes: (docs: NoteDoc[]) => void,
    onFolders: (docs: FolderDoc[]) => void,
    onHandwriting: (doc: HandwritingDoc | null) => void,
    onError: (err: unknown) => void,
  ): () => void;
  getContents(path: string): Promise<SceneElement[]>;
  /**
   * Upload a note: its contents first (when given), then its details, but only if the
   * account's copy is still upload `expect` (0 for a note it doesn't have). Null when
   * another device got there first.
   */
  putNote(doc: NoteUpload, contents: SceneElement[] | null, expect: number): Promise<NoteDoc | null>;
  /** Delete a note for good, everywhere. */
  forgetNote(id: string): Promise<void>;
  putFolder(doc: FolderDoc): Promise<void>;
  hasAsset(id: string): Promise<boolean>;
  putAsset(id: string, blob: Blob): Promise<void>;
  getAsset(id: string): Promise<Blob | null>;
  putHandwriting(h: Handwriting, key: string, updatedAt: number): Promise<void>;
  getHandwriting(doc: HandwritingDoc): Promise<Handwriting | null>;
}

/** What was last synced, per note and folder, so changes on either side can be told apart. */
export interface SyncState {
  notes: Record<string, { rev: number; updatedAt: number; key: string; data?: string }>;
  folders: Record<string, string>;
  /** Pictures known to be in the account. */
  assets: string[];
  /** The handwriting's fingerprint as last synced, here and in the account. */
  handwriting?: { mine?: string; theirs?: string };
}

export const emptyState = (): SyncState => ({ notes: {}, folders: {}, assets: [] });

export interface Local {
  listNotes(): Promise<NoteMeta[]>;
  elements(id: string): Promise<SceneElement[]>;
  saveNote(meta: NoteMeta, elements?: SceneElement[]): Promise<void>;
  deleteNote(id: string): Promise<void>;
  listFolders(): Promise<Folder[]>;
  putFolder(f: Folder): Promise<void>;
  deleteFolder(id: string): Promise<void>;
  getAsset(id: string): Promise<Blob | null>;
  putAsset(id: string, blob: Blob): Promise<void>;
  handwriting(): Promise<Handwriting | null>;
  setHandwriting(h: Handwriting): Promise<void>;
  state(): Promise<SyncState>;
  setState(s: SyncState): Promise<void>;
  /** Hear about changes made on this device. */
  onChange(fn: () => void): () => void;
}
