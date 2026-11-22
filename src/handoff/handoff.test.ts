import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createNote, getAsset, listNotes, loadNote, putAsset, saveNote } from '../store/db';
import type { ImageElement } from '../engine/types';
import { applyHandoff, mergeChoice, packNotes, payloadBytes, payloadFrom } from './payload';
import { codeOf, handoffLink, keyOf, meetingIdOf, newSecret, open, qrTextOf, receiveCodeFrom, seal, secretFromCode } from './seal';

describe('the handoff code', () => {
  it('reads back the same secret, typed or scanned, in any case and with spaces', async () => {
    const secret = newSecret();
    const code = codeOf(secret);
    expect(code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]$/);
    expect(secretFromCode(code)).toEqual(secret);
    expect(secretFromCode(code.toLowerCase().replace(/-/g, ' '))).toEqual(secret);
    expect(secretFromCode(qrTextOf(secret))).toEqual(secret);
  });

  it('puts the code in a link any camera opens, after the # so it never reaches a server', () => {
    const secret = newSecret();
    const link = qrTextOf(secret, 'https://notes.example/app/');
    expect(link).toBe(`https://notes.example/app/#receive=${codeOf(secret)}`);
    expect(secretFromCode(link)).toEqual(secret);
    expect(receiveCodeFrom(link)).toBe(codeOf(secret));
    // Not an ordinary web page: the marked text instead.
    expect(qrTextOf(secret, null)).toBe(`GLASSNOTE-HANDOFF:${codeOf(secret)}`);
    expect(secretFromCode(qrTextOf(secret, null))).toEqual(secret);
    // A link whose code was mistyped is refused, as is a link with no code.
    const bad = link.slice(0, -1) + (link.endsWith('A') ? 'B' : 'A');
    expect(secretFromCode(bad)).toBeNull();
    expect(secretFromCode('https://notes.example/app/')).toBeNull();
  });

  it('says which way the notes go: a send link asks the device opening it to send', () => {
    const secret = newSecret();
    const send = qrTextOf(secret, 'https://notes.example/', 'send');
    expect(send).toBe(`https://notes.example/#send=${codeOf(secret)}`);
    expect(handoffLink(send)).toEqual({ kind: 'send', code: codeOf(secret) });
    expect(secretFromCode(send)).toEqual(secret);
    expect(handoffLink(qrTextOf(secret, 'https://notes.example/')).kind).toBe('receive');
    // Where no link can be made, the marked text still says which way.
    expect(handoffLink(qrTextOf(secret, null, 'send'))).toEqual({ kind: 'send', code: codeOf(secret) });
    expect(secretFromCode(qrTextOf(secret, null, 'send'))).toEqual(secret);
    // A typed code says nothing about the way.
    expect(handoffLink(codeOf(secret)).kind).toBeNull();
  });

  it('catches a mistyped letter and refuses anything else', () => {
    const code = codeOf(newSecret());
    const i = 2;
    const wrong = code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1);
    expect(secretFromCode(wrong)).toBeNull();
    expect(secretFromCode('hello')).toBeNull();
    expect(secretFromCode('https://example.com')).toBeNull();
  });

  it('gives both devices the same meeting place, which says nothing of the code', async () => {
    const secret = newSecret();
    const id = await meetingIdOf(secret);
    expect(id).toBe(await meetingIdOf(Uint8Array.from(secret)));
    expect(id).toMatch(/^glassnote-[0-9a-f]{24}$/);
    expect(id).not.toContain(codeOf(secret).replace(/-/g, '').toLowerCase());
  });
});

describe('sealing', () => {
  it('opens with the same code and not with another', async () => {
    const secret = newSecret();
    const text = new TextEncoder().encode('a note '.repeat(200));
    const sealed = await seal(await keyOf(secret), text);
    expect(sealed.length).toBeLessThan(text.length);
    expect(new TextDecoder().decode(await open(await keyOf(secret), sealed))).toBe('a note '.repeat(200));
    await expect(open(await keyOf(newSecret()), sealed)).rejects.toThrow();
  });
});

describe('merging handed notes', () => {
  it('adds, replaces, keeps, or keeps both', () => {
    expect(mergeChoice(undefined, { updatedAt: 5 }, undefined)).toBe('add');
    expect(mergeChoice({ updatedAt: 5 }, { updatedAt: 5 }, 5)).toBe('keep');
    // Changed only on the other device since they last agreed.
    expect(mergeChoice({ updatedAt: 5 }, { updatedAt: 9 }, 5)).toBe('replace');
    // Changed only here.
    expect(mergeChoice({ updatedAt: 9 }, { updatedAt: 5 }, 5)).toBe('keep');
    // Changed on both.
    expect(mergeChoice({ updatedAt: 8 }, { updatedAt: 9 }, 5)).toBe('both');
    // Never handed before and different: both are kept, to be safe.
    expect(mergeChoice({ updatedAt: 8 }, { updatedAt: 9 }, undefined)).toBe('both');
  });

  it('carries notes with their pictures, and keeps both when both were changed', async () => {
    const { meta } = await createNote();
    const image: ImageElement = { id: 'i', type: 'image', cx: 0, cy: 0, w: 10, h: 10, rotation: 0, assetId: 'pic1' };
    await putAsset('pic1', new Blob(['png'], { type: 'image/png' }));
    await saveNote({ ...meta, title: 'Biology', updatedAt: 100 }, [image]);
    const packed = await packNotes([meta.id]);
    const roundTrip = payloadFrom(payloadBytes(packed));
    expect(roundTrip.notes[0].meta.title).toBe('Biology');
    expect(roundTrip.assets.pic1).toBeDefined();

    // As if arriving on a device where the note was also changed since the last handoff.
    await saveNote({ ...meta, title: 'Biology', updatedAt: 150 }, []);
    const arriving = { ...roundTrip, notes: [{ ...roundTrip.notes[0], meta: { ...roundTrip.notes[0].meta, updatedAt: 160 } }] };
    const r = await applyHandoff(arriving, { [meta.id]: 120 }, 'phone');
    expect(r.both).toBe(1);
    const titles = (await listNotes()).map((n) => n.title);
    expect(titles).toContain('Biology (from this phone)');
    expect((await loadNote(meta.id))?.meta.updatedAt).toBe(160);
    expect(await getAsset('pic1')).not.toBeNull();
    expect(r.agreed[meta.id]).toBe(160);
  });

  it('refuses a backup that was not sent as a handoff', () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ app: 'glassnote', version: 1, kind: 'library', notes: [], folders: [], assets: {}, exportedAt: 0 }));
    expect(() => payloadFrom(bytes)).toThrow();
  });
});
