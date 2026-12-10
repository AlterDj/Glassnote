import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { SceneElement } from '@/engine/types';
import { createAutosave } from './autosave';
import { createNote, loadNote } from './db';

const dot = (id: string) => ({ id, type: 'stroke', points: [0, 0, 1] }) as unknown as SceneElement;

describe('a change from another device while writing', () => {
  it('what was written here and not yet saved is still saved', async () => {
    const { meta } = await createNote('Plan');
    let elements = [dot('a')];
    const autosave = createAutosave(meta, () => ({ elements, camera: meta.camera, paper: meta.paper }), 10_000);
    autosave.schedule('doc');
    const unsaved = autosave.unsaved();
    elements = [dot('a'), dot('theirs')];
    autosave.adopt({ ...meta, updatedAt: 5 }, unsaved);
    await autosave.flush();
    expect((await loadNote(meta.id))?.elements.map((e) => e.id)).toEqual(['a', 'theirs']);
  });

  it('with nothing waiting, it counts as saved', async () => {
    const { meta } = await createNote('Plan');
    const autosave = createAutosave(meta, () => ({ elements: [], camera: meta.camera, paper: meta.paper }), 10_000);
    autosave.adopt({ ...meta, title: 'Plan B', updatedAt: 5 });
    await autosave.flush();
    expect(autosave.meta()).toMatchObject({ title: 'Plan B', updatedAt: 5 });
  });

  it('a new title typed here stays', async () => {
    const { meta } = await createNote('Plan');
    const autosave = createAutosave(meta, () => ({ elements: [], camera: meta.camera, paper: meta.paper }), 10_000);
    autosave.update({ title: 'Mine' });
    expect(autosave.adopt({ ...meta, title: 'Theirs' }, autosave.unsaved())).toBe('Mine');
    await autosave.flush();
    expect((await loadNote(meta.id))?.meta.title).toBe('Mine');
  });
});
