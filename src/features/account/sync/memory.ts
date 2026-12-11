import type { SceneElement } from '@/engine/types';
import type { Folder, NoteMeta } from '@/lib/storage/db';
import type { Handwriting } from '@/lib/storage/handwriting';
import {
  emptyState,
  type FolderDoc,
  type HandwritingDoc,
  type Local,
  type NotePrints,
  type NoteDoc,
  type Remote,
  type SyncState,
} from './types';

/**
 * Stand-ins for the account and for a device's storage, kept in memory: for tests, and
 * for trying syncing without a Firebase project.
 */

const clone = <T>(v: T): T => structuredClone(v);

export class MemoryRemote implements Remote {
  notes = new Map<string, NoteDoc>();
  contents = new Map<string, SceneElement[]>();
  folders = new Map<string, FolderDoc>();
  assets = new Map<string, Blob>();
  hw: HandwritingDoc | null = null;
  hwData = new Map<string, Handwriting>();
  /** Off: every call fails, as with no connection. */
  online = true;
  private watchers: {
    notes: (d: NoteDoc[]) => void;
    folders: (d: FolderDoc[]) => void;
    hw: (d: HandwritingDoc | null) => void;
  }[] = [];
  private uploads = 0;

  private check(): void {
    if (!this.online) throw new TypeError('Failed to fetch');
  }

  private tell(): void {
    for (const w of this.watchers) {
      w.notes([...this.notes.values()].map(clone));
      w.folders([...this.folders.values()].map(clone));
      w.hw(clone(this.hw));
    }
  }

  watch(
    onNotes: (d: NoteDoc[]) => void,
    onFolders: (d: FolderDoc[]) => void,
    onHw: (d: HandwritingDoc | null) => void,
  ): () => void {
    const w = { notes: onNotes, folders: onFolders, hw: onHw };
    this.watchers.push(w);
    queueMicrotask(() => this.tell());
    return () => {
      this.watchers = this.watchers.filter((x) => x !== w);
    };
  }

  async wake(): Promise<void> {
    if (this.online) this.tell();
  }

  async getContents(path: string): Promise<SceneElement[]> {
    this.check();
    return clone(this.contents.get(path) ?? []);
  }

  async putNote(doc: Parameters<Remote['putNote']>[0], contents: SceneElement[] | null, expect: number) {
    this.check();
    const now = this.notes.get(doc.id);
    if ((now?.rev ?? 0) !== expect) return null;
    let data = now?.data;
    if (contents) {
      data = `notes/${doc.id}/${expect + 1}-${++this.uploads}`;
      this.contents.set(data, clone(contents));
      if (now?.data) this.contents.delete(now.data);
    }
    const next: NoteDoc = { ...clone(doc), rev: expect + 1, ...(data ? { data } : {}) };
    this.notes.set(doc.id, next);
    this.tell();
    return clone(next);
  }

  async forgetNote(id: string): Promise<number> {
    this.check();
    const now = this.notes.get(id);
    if (now?.data) this.contents.delete(now.data);
    const rev = (now?.rev ?? 0) + 1;
    this.notes.set(id, { id, rev, gone: true } as NoteDoc);
    this.tell();
    return rev;
  }

  async putFolder(doc: FolderDoc): Promise<void> {
    this.check();
    this.folders.set(doc.id, clone(doc));
    this.tell();
  }

  async hasAsset(id: string): Promise<boolean> {
    this.check();
    return this.assets.has(id);
  }

  async putAsset(id: string, blob: Blob): Promise<void> {
    this.check();
    this.assets.set(id, blob);
  }

  async getAsset(id: string): Promise<Blob | null> {
    this.check();
    return this.assets.get(id) ?? null;
  }

  async putHandwriting(h: Handwriting, key: string, updatedAt: number): Promise<void> {
    this.check();
    const data = `hw/${updatedAt}-${++this.uploads}`;
    this.hwData.set(data, clone(h));
    this.hw = { key, updatedAt, data };
    this.tell();
  }

  async getHandwriting(doc: HandwritingDoc): Promise<Handwriting | null> {
    this.check();
    return clone(this.hwData.get(doc.data) ?? null);
  }
}

export class MemoryLocal implements Local {
  notes = new Map<string, NoteMeta>();
  data = new Map<string, SceneElement[]>();
  folders = new Map<string, Folder>();
  assets = new Map<string, Blob>();
  hw: Handwriting | null = null;
  saved: SyncState = emptyState();
  printed = new Map<string, NotePrints>();
  private listeners = new Set<() => void>();

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  async listNotes(): Promise<NoteMeta[]> {
    return [...this.notes.values()].map(clone);
  }
  async elements(id: string): Promise<SceneElement[]> {
    return clone(this.data.get(id) ?? []);
  }
  async saveNote(meta: NoteMeta, elements?: SceneElement[]): Promise<void> {
    this.notes.set(meta.id, clone(meta));
    if (elements) this.data.set(meta.id, clone(elements));
    this.changed();
  }
  async replaceNote(meta: NoteMeta, elements: SceneElement[] | undefined, was: number | null): Promise<boolean> {
    if ((this.notes.get(meta.id)?.updatedAt ?? null) !== was) return false;
    await this.saveNote(meta, elements);
    return true;
  }
  async deleteNote(id: string): Promise<void> {
    this.notes.delete(id);
    this.data.delete(id);
    this.changed();
  }
  async listFolders(): Promise<Folder[]> {
    return [...this.folders.values()].map(clone);
  }
  async putFolder(f: Folder): Promise<void> {
    this.folders.set(f.id, clone(f));
    this.changed();
  }
  async deleteFolder(id: string): Promise<void> {
    this.folders.delete(id);
    this.changed();
  }
  async getAsset(id: string): Promise<Blob | null> {
    return this.assets.get(id) ?? null;
  }
  async putAsset(id: string, blob: Blob): Promise<void> {
    this.assets.set(id, blob);
  }
  async handwriting(): Promise<Handwriting | null> {
    return clone(this.hw);
  }
  async setHandwriting(h: Handwriting): Promise<void> {
    this.hw = clone(h);
    this.changed();
  }
  async state(): Promise<SyncState> {
    return clone(this.saved);
  }
  async setState(s: SyncState): Promise<void> {
    this.saved = clone(s);
  }
  async prints(id: string): Promise<NotePrints | null> {
    return clone(this.printed.get(id) ?? null);
  }
  async setPrints(id: string, prints: NotePrints | null): Promise<void> {
    if (prints) this.printed.set(id, clone(prints));
    else this.printed.delete(id);
  }
  alone<T>(work: () => Promise<T>): Promise<T> {
    return work();
  }
  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}
