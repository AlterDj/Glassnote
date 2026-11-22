import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { StrokeElement } from '../engine/types';
import { createAutosave } from './autosave';
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  duplicateNote,
  emptyTrash,
  getAsset,
  listFolders,
  listNotes,
  listThumbs,
  loadNote,
  putAsset,
  putThumb,
  renameFolder,
  restoreNote,
  saveNote,
  startUp,
  trashNote,
  updateNote,
} from './db';
import { arrangeNotes, formatWhen } from '@/features/library/arrange';

const stroke = (id: string): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fountain',
  color: '#2358d8',
  size: 3,
  points: [1, 2, 0.5, 3.25, 4.5, 0.61],
});

describe('note storage', () => {
  it('opens a fresh note on first run, then the library, or the note that was open', async () => {
    const first = await startUp(null);
    expect(first?.elements).toEqual([]);
    expect(await startUp(null)).toBeNull();
    expect((await startUp(first!.meta.id))?.meta.id).toBe(first!.meta.id);
    expect(await startUp('gone')).toBeNull();
  });

  it('creates only one note when started twice at the same moment', async () => {
    for (const n of await listNotes()) await deleteNote(n.id);
    const [a, b] = await Promise.all([startUp(null), startUp(null)]);
    expect(a?.meta.id).toBe(b?.meta.id);
    expect(await listNotes()).toHaveLength(1);
  });

  it('round-trips ink and camera', async () => {
    const note = await createNote('Physics');
    const elements = [stroke('a'), stroke('b')];
    await saveNote({ ...note.meta, camera: { x: 12, y: -8, zoom: 1.5 } }, elements);

    const loaded = await loadNote(note.meta.id);
    expect(loaded?.meta.title).toBe('Physics');
    expect(loaded?.meta.camera).toEqual({ x: 12, y: -8, zoom: 1.5 });
    expect(loaded?.elements).toEqual(elements);
  });

  it('reads black ink from the first build as paper-contrast ink', async () => {
    const note = await createNote();
    await saveNote(note.meta, [{ ...stroke('a'), color: '#1b1b1f' }]);
    const [first] = (await loadNote(note.meta.id))!.elements;
    expect(first.type === 'stroke' && first.color).toBe('ink');
  });

  it('keeps the ink when only metadata is saved', async () => {
    const note = await createNote();
    await saveNote(note.meta, [stroke('a')]);
    await saveNote({ ...note.meta, title: 'Renamed' });

    const loaded = await loadNote(note.meta.id);
    expect(loaded?.meta.title).toBe('Renamed');
    expect(loaded?.elements).toHaveLength(1);
  });

  it('lists the most recently edited note first and deletes cleanly', async () => {
    const older = await createNote('Older');
    const newer = await createNote('Newer');
    await saveNote({ ...older.meta, updatedAt: 1000 });
    await saveNote({ ...newer.meta, updatedAt: 2000 });

    const titles = (await listNotes()).map((n) => n.title);
    expect(titles.indexOf('Newer')).toBeLessThan(titles.indexOf('Older'));

    await deleteNote(older.meta.id);
    expect(await loadNote(older.meta.id)).toBeNull();
  });
});

describe('library', () => {
  it('renames, pins and files a note without touching its ink', async () => {
    const note = await createNote('Draft');
    await saveNote(note.meta, [stroke('a')]);
    const folder = await createFolder('Physics');
    await updateNote(note.meta.id, { title: 'Final', pinned: true, folderId: folder.id });

    const loaded = await loadNote(note.meta.id);
    expect(loaded?.meta).toMatchObject({ title: 'Final', pinned: true, folderId: folder.id });
    expect(loaded?.elements).toHaveLength(1);
  });

  it('reads notes saved before folders existed as loose and unpinned', async () => {
    const note = await createNote('Old');
    const { folderId: _f, pinned: _p, ...old } = note.meta;
    await saveNote(old as typeof note.meta);
    const listed = (await listNotes()).find((n) => n.id === note.meta.id);
    expect(listed).toMatchObject({ folderId: null, pinned: false });
  });

  it('hides a deleted note, brings it back on undo, and removes it for good otherwise', async () => {
    const kept = await createNote('Kept');
    const gone = await createNote('Gone');
    await trashNote(kept.meta.id);
    await trashNote(gone.meta.id);
    const ids = async () => (await listNotes()).map((n) => n.id);
    expect(await ids()).not.toContain(kept.meta.id);
    expect(await loadNote(kept.meta.id)).toBeNull();

    await restoreNote(kept.meta.id);
    await emptyTrash();
    expect(await ids()).toContain(kept.meta.id);
    expect(await ids()).not.toContain(gone.meta.id);
    await restoreNote(gone.meta.id);
    expect(await loadNote(gone.meta.id)).toBeNull();
  });

  it('duplicates a note with its ink and thumbnail', async () => {
    const note = await createNote('Plan');
    await saveNote({ ...note.meta, pinned: true }, [stroke('a')]);
    await putThumb(note.meta.id, new Blob(['t']));

    const copy = await duplicateNote(note.meta.id);
    expect(copy).toMatchObject({ title: 'Plan copy', pinned: false });
    expect(copy!.id).not.toBe(note.meta.id);
    expect((await loadNote(copy!.id))?.elements).toHaveLength(1);
    expect((await listThumbs()).has(copy!.id)).toBe(true);
  });

  it('keeps a picture while any note still shows it', async () => {
    const picture = {
      id: 'i',
      type: 'image' as const,
      assetId: 'shared',
      cx: 0,
      cy: 0,
      w: 10,
      h: 10,
      rotation: 0,
    };
    await putAsset('shared', new Blob(['abc']));
    const a = await createNote('A');
    await saveNote(a.meta, [picture]);
    const b = await duplicateNote(a.meta.id);

    await deleteNote(a.meta.id);
    expect(await getAsset('shared')).not.toBeNull();
    await deleteNote(b!.id);
    expect(await getAsset('shared')).toBeNull();
    expect((await listThumbs()).has(a.meta.id)).toBe(false);
  });

  it('renames a folder, and deleting it keeps its notes', async () => {
    const folder = await createFolder('Maths');
    const note = await createNote('Algebra', folder.id);
    await renameFolder(folder.id, 'Mathematics');
    expect((await listFolders()).find((f) => f.id === folder.id)?.name).toBe('Mathematics');

    await deleteFolder(folder.id);
    expect((await listFolders()).some((f) => f.id === folder.id)).toBe(false);
    expect((await loadNote(note.meta.id))?.meta.folderId).toBeNull();
  });

  it('filters by folder and title, and sorts with pinned notes first', () => {
    const base = {
      paper: { color: '#fff', pattern: 'blank' as const },
      camera: { x: 0, y: 0, zoom: 1 },
    };
    const notes = [
      { ...base, id: '1', title: 'beta', createdAt: 1, updatedAt: 30, folderId: 'f', pinned: false },
      { ...base, id: '2', title: 'Alpha', createdAt: 2, updatedAt: 20, folderId: null, pinned: false },
      { ...base, id: '3', title: 'Gamma 10', createdAt: 3, updatedAt: 10, folderId: 'f', pinned: true },
      { ...base, id: '4', title: 'Gamma 9', createdAt: 4, updatedAt: 5, folderId: null, pinned: false },
    ];
    const ids = (q: Parameters<typeof arrangeNotes>[1]) => arrangeNotes(notes, q).map((n) => n.id);

    expect(ids({ folderId: null, search: '', sort: 'edited' })).toEqual(['3', '1', '2', '4']);
    expect(ids({ folderId: null, search: '', sort: 'created' })).toEqual(['3', '4', '2', '1']);
    expect(ids({ folderId: null, search: '', sort: 'title' })).toEqual(['3', '2', '1', '4']);
    expect(ids({ folderId: 'f', search: '', sort: 'edited' })).toEqual(['3', '1']);
    expect(ids({ folderId: null, search: ' GAM ', sort: 'title' })).toEqual(['3', '4']);
  });

  it('writes dates the short way', () => {
    const now = new Date(2026, 10, 12, 15, 0).getTime();
    expect(formatWhen(new Date(2026, 10, 12, 9, 5).getTime(), now, 'en-GB')).toBe('9:05');
    expect(formatWhen(new Date(2026, 10, 11, 23, 0).getTime(), now, 'en-GB')).toBe('Yesterday');
    expect(formatWhen(new Date(2026, 2, 3).getTime(), now, 'en-GB')).toBe('3 Mar');
    expect(formatWhen(new Date(2025, 2, 3).getTime(), now, 'en-GB')).toBe('3 Mar 2025');
  });
});

describe('assets', () => {
  it('stores a picture and returns nothing for an unknown id', async () => {
    await putAsset('pic', new Blob(['abc'], { type: 'image/png' }));
    const back = await getAsset('pic');
    expect(back?.size).toBe(3);
    expect(await getAsset('missing')).toBeNull();
  });
});

describe('autosave', () => {
  it('writes ink on flush and leaves it alone for camera-only changes', async () => {
    const note = await createNote();
    let elements = [stroke('a')];
    let camera = { x: 0, y: 0, zoom: 1 };
    const paper = { color: '#1d1f23', pattern: 'grid' as const };
    const autosave = createAutosave(note.meta, () => ({ elements, camera, paper }), 10_000);

    autosave.schedule('doc');
    await autosave.flush();
    expect((await loadNote(note.meta.id))?.elements).toHaveLength(1);

    // A camera-only save must not touch the stored ink, even if memory has moved on.
    elements = [];
    camera = { x: 40, y: 50, zoom: 2 };
    autosave.schedule('camera');
    await autosave.flush();

    const loaded = await loadNote(note.meta.id);
    expect(loaded?.meta.camera).toEqual(camera);
    expect(loaded?.meta.paper).toEqual(paper);
    expect(loaded?.elements).toHaveLength(1);
  });
});
