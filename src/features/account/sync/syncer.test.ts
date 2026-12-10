import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SceneElement, StrokeElement } from '@/engine/types';
import type { NoteMeta } from '@/lib/storage/db';
import { MemoryLocal, MemoryRemote } from './memory';
import { Syncer, unsentNotes } from './syncer';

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
  vi.restoreAllMocks();
});

/** An account with two devices on it: a phone and a computer. */
function twoDevices() {
  const cloud = new MemoryRemote();
  const phone = new MemoryLocal();
  const computer = new MemoryLocal();
  const p = new Syncer(cloud, phone, 'phone', { delay: 0 });
  const c = new Syncer(cloud, computer, 'computer', { delay: 0 });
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

  it('a note changed on both before syncing is merged into the one note', async () => {
    const { cloud, phone, computer, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1'), stroke('s2')]);
    await settle();
    cloud.online = false;
    await phone.saveNote(meta('n1', 'Plan', 30), [stroke('s1'), stroke('s2'), stroke('phone')]);
    await computer.saveNote(meta('n1', 'Plan B', 20), [stroke('s1'), stroke('computer')]);
    cloud.online = true;
    await settle();
    for (const device of [phone, computer]) {
      expect(titles(device)).toEqual(['Plan B']);
      expect((await device.elements('n1')).map((e) => e.id).sort()).toEqual(['computer', 'phone', 's1']);
    }
    expect(await phone.elements('n1')).toEqual(await computer.elements('n1'));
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

describe('a round cut short', () => {
  it('a device never takes its own upload for another device’s', async () => {
    const { cloud, phone, p, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    // One note goes up, the next one never does.
    const put = cloud.putNote.bind(cloud);
    cloud.putNote = async (doc, contents, expect) => {
      if (doc.id === 'bad') throw new Error('too big');
      return put(doc, contents, expect);
    };
    await phone.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('s2')]);
    await phone.saveNote(meta('bad', 'Bad', 20), [stroke('b')]);
    await p.run();
    await phone.saveNote(meta('n1', 'Plan', 30), [stroke('s1'), stroke('s2'), stroke('s3')]);
    for (let i = 0; i < 3; i++) await p.run();
    expect(titles(phone)).toEqual(['Bad', 'Plan']);
  });

  it('whatever step it is cut short at, nothing is doubled or lost', async () => {
    // Every call to the account or to storage, in turn, is the last one that round makes.
    let cuts = 0;
    for (let cut = 1; cut < 40; cut++) {
      const { cloud, phone, computer, settle } = twoDevices();
      await phone.putAsset('a1', new Blob(['png']));
      await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
      await settle();
      let calls = 0;
      let cutting = true;
      const breakable = <T extends object>(target: T, names: (keyof T)[]) => {
        for (const name of names) {
          const real = (target[name] as (...a: unknown[]) => Promise<unknown>).bind(target);
          target[name] = (async (...args: unknown[]) => {
            // The call itself gets through: only its answer is lost.
            const answer = await real(...args);
            if (cutting && ++calls === cut) throw new Error('cut short');
            return answer;
          }) as T[keyof T];
        }
      };
      breakable(cloud, ['putNote', 'putAsset', 'getContents', 'forgetNote']);
      breakable(phone, ['setState', 'setPrints', 'replaceNote']);
      vi.spyOn(console, 'error').mockImplementation(() => {});
      await computer.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('computer')]);
      await phone.saveNote(meta('n1', 'Plan', 30), [stroke('s1'), stroke('phone'), picture('p1', 'a1')]);
      await settle();
      cutting = false;
      if (calls >= cut) cuts++;
      await phone.saveNote(meta('n1', 'Plan', Date.now()), [...(await phone.elements('n1')), stroke('more')]);
      await settle();
      for (const device of [phone, computer]) {
        expect(titles(device)).toEqual(['Plan']);
        expect((await device.elements('n1')).map((e) => e.id).sort()).toEqual([
          'computer',
          'more',
          'p1',
          'phone',
          's1',
        ]);
      }
      for (const s of syncers) s.stop();
    }
    // That it was cut short at all, and more than at the first step or two.
    expect(cuts).toBeGreaterThan(8);
  });

  it('one note that fails does not hold up the others', async () => {
    const { cloud, phone, computer, p, c } = twoDevices();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const put = cloud.putNote.bind(cloud);
    cloud.putNote = async (...a) => (a[0].id === 'bad' ? Promise.reject(new Error('no')) : put(...a));
    await phone.saveNote(meta('bad', 'Bad', 99), [stroke('b')]);
    for (let i = 0; i < 5; i++) await phone.saveNote(meta(`n${i}`, `Note ${i}`, i), [stroke('s')]);
    await new Promise((r) => setTimeout(r, 0));
    await p.run();
    await c.run();
    expect(titles(computer)).toHaveLength(5);
    expect(await unsentNotes(phone)).toEqual(['bad']);
  });

  it('once stopped, a round under way deletes nothing from the account', async () => {
    const { cloud, phone, p, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    await phone.deleteNote('n1');
    const list = phone.listNotes.bind(phone);
    // Stopped while the round is looking at what is here.
    phone.listNotes = async () => {
      p.stop();
      return list();
    };
    await p.run();
    expect(cloud.notes.get('n1')?.gone).toBeUndefined();
  });
});

describe('notes that should not be sent, or not be deleted', () => {
  it('the blank note a new device starts with stays off the account', async () => {
    const { cloud, phone, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Untitled', 10), []);
    await settle();
    expect(cloud.notes.size).toBe(0);
    await phone.saveNote(meta('n1', 'Untitled', 20), [stroke('s1')]);
    await settle();
    expect(cloud.notes.size).toBe(1);
  });

  it('a note deleted for good on one device but written in on the other comes back', async () => {
    const { cloud, phone, computer, p, c, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    await computer.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('new')]);
    await phone.deleteNote('n1');
    await p.run();
    expect(cloud.notes.get('n1')?.gone).toBe(true);
    await c.run();
    await settle();
    expect((await phone.elements('n1')).map((e) => e.id)).toEqual(['s1', 'new']);
  });

  it('writing that lands while a change comes in is not written over', async () => {
    const { phone, computer, cloud, settle } = twoDevices();
    await phone.saveNote(meta('n1', 'Plan', 10), [stroke('s1')]);
    await settle();
    const get = cloud.getContents.bind(cloud);
    let wrote = false;
    cloud.getContents = async (path) => {
      const out = await get(path);
      if (!wrote) {
        wrote = true;
        await computer.saveNote(meta('n1', 'Plan', 25), [stroke('s1'), stroke('here')]);
      }
      return out;
    };
    await phone.saveNote(meta('n1', 'Plan', 20), [stroke('s1'), stroke('there')]);
    await settle();
    for (const d of [phone, computer])
      expect((await d.elements('n1')).map((e) => e.id).sort()).toEqual(['here', 's1', 'there']);
  });
});
