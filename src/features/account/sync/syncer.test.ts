import { afterEach, describe, expect, it } from 'vitest';
import type { SceneElement, StrokeElement } from '@/engine/types';
import type { NoteMeta } from '@/lib/storage/db';
import { MemoryLocal, MemoryRemote } from './memory';
import { Syncer } from './syncer';

const stroke = (id: string): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fountain',
  color: '#222',
  size: 3,
  points: [0, 0, 0.5, 10, 10, 0.5],
});
const picture = (id: string, assetId: string): SceneElement =>
  ({ id, type: 'image', assetId, cx: 0, cy: 0, w: 10, h: 10, rotation: 0 }) as SceneElement;

const meta = (id: string, title: string, updatedAt: number, more: Partial<NoteMeta> = {}): NoteMeta => ({
  id,
  title,
  createdAt: 1,
  updatedAt,
  paper: { color: '#ffffff', pattern: 'blank' } as NoteMeta['paper'],
  camera: { x: 0, y: 0, zoom: 1 },
  folderId: null,
  pinned: false,
  ...more,
});

let syncers: Syncer[] = [];
afterEach(() => {
  for (const s of syncers) s.stop();
  syncers = [];
});

/** An account with two devices on it: a phone and a computer. */
function twoDevices() {
  const cloud = new MemoryRemote();
  const phone = new MemoryLocal();
  const computer = new MemoryLocal();
  const p = new Syncer(cloud, phone, 'phone', undefined, 0);
  const c = new Syncer(cloud, computer, 'computer', undefined, 0);
  syncers.push(p, c);
  p.start();
  c.start();
  /** Let both devices catch up with each other. */
  const settle = async () => {
    await new Promise((r) => setTimeout(r, 0));
    for (let i = 0; i < 3; i++) {
      await p.run();
      await c.run();
    }
  };
  return { cloud, phone, computer, p, c, settle };
}

const titles = (l: MemoryLocal) => [...l.notes.values()].map((n) => n.title).sort();

describe('syncing notes', () => {
  it('a note made on one device appears on the other, and edits travel back', async () => {
    const { phone, computer, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    expect(titles(computer)).toEqual(['Plan']);
    expect(await computer.elements('n1')).toEqual([stroke('s1')]);

    await computer.saveNote({ ...(computer.notes.get('n1') as NoteMeta), title: 'Plan B', updatedAt: 20 }, [
      stroke('s1'),
      stroke('s2'),
    ]);
    await settle();
    expect(titles(phone)).toEqual(['Plan B']);
    expect((await phone.elements('n1')).map((e) => e.id)).toEqual(['s1', 's2']);
  });

  it('a note changed on both before syncing is kept twice, the newer as the note', async () => {
    const { cloud, phone, computer, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    cloud.online = false;
    await phone.saveNote(meta('n1', 'Plan', 30), [stroke('s1'), stroke('phone')]);
    await computer.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('computer')]);
    cloud.online = true;
    await settle();
    for (const device of [phone, computer]) {
      expect(titles(device)).toEqual(['Plan', 'Plan (from your computer)']);
      expect((await device.elements('n1')).map((e) => e.id)).toEqual(['s1', 'phone']);
    }
  });

  it('the trash and deleting for good reach every device', async () => {
    const { phone, computer, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Old', 10), [stroke('s1')]);
    await settle();
    await phone.saveNote(meta('n1', 'Old', 10, { deletedAt: 50 }));
    await settle();
    expect(computer.notes.get('n1')?.deletedAt).toBe(50);
    await phone.deleteNote('n1');
    await settle();
    expect(computer.notes.has('n1')).toBe(false);
  });

  it('pictures are sent once and fetched where missing', async () => {
    const { cloud, phone, computer, settle } = twoDevices();
    await phone.putAsset('a1', new Blob(['png']));
    await phone.saveNote(meta('n1', 'Photo', 10), [picture('p1', 'a1')]);
    await settle();
    expect(cloud.assets.has('a1')).toBe(true);
    expect(await computer.getAsset('a1')).not.toBeNull();
  });

  it('a note open in the editor takes the change, and is never replaced under it', async () => {
    const { phone, computer, c, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    const applied: string[][] = [];
    c.setOpen({ id: 'n1', apply: (_m, els) => els && applied.push(els.map((e) => e.id)) });
    await phone.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('s2')]);
    await settle();
    expect(applied).toEqual([['s1', 's2']]);
    expect((await computer.elements('n1')).map((e) => e.id)).toEqual(['s1', 's2']);
  });
});

describe('syncing folders and handwriting', () => {
  it('folders are made, renamed and deleted everywhere', async () => {
    const { phone, computer, settle } = twoDevices();
    await phone.putFolder({ id: 'f1', name: 'School', createdAt: 1 });
    await settle();
    expect(computer.folders.get('f1')?.name).toBe('School');
    await computer.putFolder({ id: 'f1', name: 'Uni', createdAt: 1 });
    await settle();
    expect(phone.folders.get('f1')?.name).toBe('Uni');
    await phone.deleteFolder('f1');
    await settle();
    expect(computer.folders.has('f1')).toBe(false);
  });

  it('handwriting taught on one device reaches the other', async () => {
    const { computer, phone, settle } = twoDevices();
    await phone.setHandwriting({ xHeight: 100, baseline: 0, glyphs: { a: [] } } as never);
    await settle();
    expect(computer.hw?.glyphs).toHaveProperty('a');
  });
});
