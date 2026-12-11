import { describe, expect, it } from 'vitest';
import type { SceneElement } from '@/engine/types';
import type { NoteMeta } from '@/lib/storage/db';
import { fold, findFolds } from './fold';
import { MemoryLocal, MemoryRemote } from './memory';
import { Syncer } from './syncer';

const el = (id: string) => ({ id, type: 'stroke', points: [0, 0, 1] }) as unknown as SceneElement;
const meta = (id: string, title: string, createdAt: number, more: Partial<NoteMeta> = {}): NoteMeta => ({
  id,
  title,
  createdAt,
  updatedAt: createdAt,
  paper: { color: '#ffffff', pattern: 'blank' } as NoteMeta['paper'],
  camera: { x: 0, y: 0, zoom: 1 },
  folderId: null,
  pinned: false,
  ...more,
});
const ids = async (l: MemoryLocal, id: string) => (await l.elements(id)).map((e) => e.id);

describe('folding copies into their note', () => {
  it('merges what a copy has more of, then lets it go', async () => {
    const l = new MemoryLocal();
    await l.saveNote(meta('n', 'Plan', 1), [el('a'), el('b')]);
    await l.saveNote(meta('c1', 'Plan (from your phone)', 2), [el('a'), el('phone')]);
    await l.saveNote(meta('c2', 'Plan (from your phone) (from your computer)', 3), [el('a'), el('pc')]);
    await l.saveNote(meta('c3', 'Plan (from this tablet)', 4), [el('a')]);
    await fold(l, await findFolds(l));
    expect([...l.notes.keys()]).toEqual(['n']);
    expect((await ids(l, 'n')).sort()).toEqual(['a', 'b', 'pc', 'phone']);
  });

  it('folds exact duplicates into the oldest, and folders of the same name', async () => {
    const l = new MemoryLocal();
    await l.putFolder({ id: 'f2', name: 'School', createdAt: 2 });
    await l.putFolder({ id: 'f1', name: 'School', createdAt: 1 });
    await l.saveNote(meta('new', 'Plan', 5, { folderId: 'f2' }), [el('a')]);
    await l.saveNote(meta('old', 'Plan', 1, { folderId: 'f2' }), [el('a')]);
    await fold(l, await findFolds(l));
    expect([...l.notes.keys()]).toEqual(['old']);
    expect(l.notes.get('old')?.folderId).toBe('f1');
    expect([...l.folders.keys()]).toEqual(['f1']);
  });

  it('a loose note takes over the folder its copy was filed in', async () => {
    const l = new MemoryLocal();
    await l.putFolder({ id: 'f', name: 'German', createdAt: 1 });
    await l.saveNote(meta('n', 'PPT', 1), [el('a')]);
    await l.saveNote(meta('c1', 'PPT (from your computer)', 2, { folderId: 'deleted' }), [el('a')]);
    await l.saveNote(meta('c2', 'PPT (from your computer)', 3, { folderId: 'f' }), [el('a')]);
    await fold(l, await findFolds(l));
    expect([...l.notes.values()]).toEqual([meta('n', 'PPT', 1, { folderId: 'f' })]);
  });

  it('leaves alone what is not a copy', async () => {
    const l = new MemoryLocal();
    await l.saveNote(meta('n', 'Plan', 1), [el('a')]);
    await l.saveNote(meta('dup', 'Plan copy', 2), [el('a')]);
    await l.saveNote(meta('other', 'Plan', 3), [el('x')]);
    await l.saveNote(meta('alone', 'Old (from your phone)', 4), [el('z')]);
    await l.saveNote(meta('unlike', 'Plan (from your phone)', 5), [el('q')]);
    await l.saveNote(meta('e1', 'Untitled', 6), []);
    await l.saveNote(meta('e2', 'Untitled', 7), []);
    expect(await findFolds(l)).toEqual({ notes: [], folders: [] });
  });

  it('two devices folding at once end with the same one note', async () => {
    const cloud = new MemoryRemote();
    const devices = [new MemoryLocal(), new MemoryLocal()];
    for (const d of devices) {
      await d.saveNote(meta('n', 'Plan', 1), [el('a')]);
      await d.saveNote(meta('c', 'Plan (from your phone)', 2), [el('a'), el('b')]);
    }
    await devices[1].saveNote(meta('again', 'Plan (from this computer)', 3), [el('a'), el('c')]);
    const syncers = devices.map((d) => new Syncer(cloud, d, 'phone', { delay: 0 }));
    for (const s of syncers) s.start();
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 5; i++) await Promise.all(syncers.map((s) => s.run()));
    for (const s of syncers) s.stop();
    for (const d of devices) {
      expect([...d.notes.keys()]).toEqual(['n']);
      expect((await ids(d, 'n')).sort()).toEqual(['a', 'b', 'c']);
    }
  });
});
