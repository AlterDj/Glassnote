import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import type { SceneElement } from '@/engine/types';
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  dropPrefs,
  listAllNotes,
  listFolders,
  saveNote,
  setPref,
} from '@/lib/storage/db';
import { deviceLocal } from './deviceLocal';
import { MemoryRemote } from './memory';
import { Syncer } from './syncer';
import { finishTakingOff, takeOff } from './takeOff';

const dot = (id: string) => ({ id, type: 'stroke', points: [0, 0, 1] }) as unknown as SceneElement;
const titles = async () => (await listAllNotes()).map((n) => n.title).sort();

let syncers: Syncer[] = [];
afterEach(async () => {
  for (const s of syncers) s.stop();
  syncers = [];
  for (const n of await listAllNotes()) await deleteNote(n.id);
  for (const f of await listFolders()) await deleteFolder(f.id);
  await dropPrefs({ prefix: '' });
});

/** A round of syncing this device's storage with the account. */
async function syncWith(cloud: MemoryRemote): Promise<Syncer> {
  const s = new Syncer(cloud, deviceLocal('me'), 'computer', { delay: 10_000 });
  syncers.push(s);
  s.start();
  await new Promise((r) => setTimeout(r, 0));
  await s.run();
  return s;
}

async function signedInWithNotes() {
  const cloud = new MemoryRemote();
  const folder = await createFolder('School');
  for (const title of ['A', 'B', 'C']) {
    const note = await createNote(title, folder.id);
    await saveNote(note.meta, [dot(title)]);
  }
  const s = await syncWith(cloud);
  expect(cloud.notes.size).toBe(3);
  return { cloud, s };
}

describe('taking an account’s notes off the device', () => {
  it('they go from here, stay in the account, and come back on signing in', async () => {
    const { cloud, s } = await signedInWithNotes();
    s.stop();
    await takeOff('me');
    expect(await titles()).toEqual([]);
    expect(await listFolders()).toEqual([]);
    await syncWith(cloud);
    expect([...cloud.notes.values()].some((n) => n.gone)).toBe(false);
    expect(await titles()).toEqual(['A', 'B', 'C']);
    expect((await listFolders()).map((f) => f.name)).toEqual(['School']);
  });

  it('a note that was never sent stays here, in its folder', async () => {
    const { s } = await signedInWithNotes();
    s.stop();
    await createNote('Only here', (await listFolders())[0].id);
    await takeOff('me');
    expect(await titles()).toEqual(['Only here']);
    expect(await listFolders()).toHaveLength(1);
  });

  it('cut short, the next start finishes it and nothing goes from the account', async () => {
    const { cloud, s } = await signedInWithNotes();
    s.stop();
    const notes = (await listAllNotes()).map((n) => n.id);
    // As left by an app closed after the first note went.
    await setPref('account.leaving', { uid: 'me', notes, folders: [], handwriting: false });
    await deleteNote(notes[0]);
    await finishTakingOff();
    expect(await titles()).toEqual([]);
    await syncWith(cloud);
    expect([...cloud.notes.values()].some((n) => n.gone)).toBe(false);
    expect(await titles()).toEqual(['A', 'B', 'C']);
  });
});
