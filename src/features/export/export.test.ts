import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import type { SceneElement, StrokeElement } from '@/engine/types';
import {
  buildBackup,
  describeImport,
  backupBlob,
  importBackup,
  importNoteFile,
  parseBackup,
} from '@/lib/storage/backup';
import {
  createFolder,
  createNote,
  deleteNote,
  getAsset,
  listFolders,
  listNotes,
  loadNote,
  putAsset,
  saveNote,
} from '@/lib/storage/db';
import { fileName } from './exportNote';
import { buildPdf, buildPdfPages } from './pdf';
import { exportBounds, exportScale, EXPORT_MARGIN } from './raster';
import { buildSvg } from './svg';

const stroke = (id: string, extra: Partial<StrokeElement> = {}): StrokeElement => ({
  id,
  type: 'stroke',
  pen: 'fineliner',
  color: 'ink',
  size: 2,
  points: [0, 0, 0.5, 100, 50, 0.5],
  ...extra,
});

const measure = (text: string, fontSize: number) => text.length * fontSize * 0.5;

describe('export area', () => {
  it('covers everything with a margin, and is nothing for an empty note', () => {
    expect(exportBounds([])).toBeNull();
    const b = exportBounds([stroke('a')])!;
    expect(b.minX).toBeLessThanOrEqual(-EXPORT_MARGIN);
    expect(b.maxX).toBeGreaterThanOrEqual(100 + EXPORT_MARGIN);
    expect(b.maxY).toBeGreaterThanOrEqual(50 + EXPORT_MARGIN);
  });

  it('lowers the pixel density for a huge note so it still fits in one canvas', () => {
    expect(exportScale(800, 600)).toBe(3);
    const k = exportScale(20_000, 10_000);
    expect(20_000 * k).toBeLessThanOrEqual(8192);
    expect(20_000 * k * 10_000 * k).toBeLessThanOrEqual(16_000_000 + 1);
  });
});

describe('file names', () => {
  it('removes characters that file systems refuse', () => {
    expect(fileName('Physics: week 3/4?', 'png')).toBe('Physics week 3 4.png');
    expect(fileName('  ', 'pdf')).toBe('Note.pdf');
    expect(fileName('..hidden', 'svg')).toBe('hidden.svg');
  });
});

describe('PDF', () => {
  it('wraps a JPEG in one page with a correct cross-reference table', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 1, 2, 3, 0xff, 0xd9]);
    const pdf = buildPdf(jpeg, 1200, 600, 400, 200);
    const text = new TextDecoder('latin1').decode(pdf);

    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/MediaBox [0 0 300 150]');
    expect(text).toContain('/Width 1200 /Height 600');
    expect(text).toContain(`/Filter /DCTDecode /Length ${jpeg.length}`);

    // Every offset in the table must point at the start of its object.
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const rows = text.slice(start).split('\n').slice(3, 8);
    rows.forEach((row, i) => {
      const offset = Number(row.slice(0, 10));
      expect(text.slice(offset, offset + 7)).toBe(`${i + 1} 0 obj`);
    });
  });

  it('shrinks a page that would be larger than PDF allows', () => {
    const text = new TextDecoder('latin1').decode(buildPdf(new Uint8Array([1]), 10, 10, 40_000, 20_000));
    expect(text).toContain('/MediaBox [0 0 14400 7200]');
  });
});

describe('a PDF of pages', () => {
  it('has one true-size page per note page', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const page = { jpeg, pixelWidth: 100, pixelHeight: 141, width: 793.7, height: 1122.5 };
    const text = new TextDecoder('latin1').decode(buildPdfPages([page, page, page]));
    expect(text).toContain('/Count 3');
    expect(text.match(/\/MediaBox \[0 0 595.28 841.88\]/g)).toHaveLength(3);
    const start = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    expect(text).toContain('/Size 12');
  });
});

describe('SVG', () => {
  const elements: SceneElement[] = [
    stroke('a'),
    stroke('h', { pen: 'highlighter', color: '#ffe14a', size: 20 }),
    {
      id: 's',
      type: 'shape',
      kind: 'arrow',
      color: '#2358d8',
      size: 3,
      cx: 50,
      cy: 50,
      w: 80,
      h: 0,
      rotation: Math.PI / 2,
    },
    { id: 't', type: 'text', text: 'a < b & c', color: 'ink', fontSize: 20, cx: 0, cy: 0, w: 90, h: 26, rotation: 0 },
    { id: 'n', type: 'sticky', text: 'Buy milk', color: '#ffe27a', cx: 200, cy: 200, w: 168, h: 168, rotation: 0 },
    { id: 'i', type: 'image', assetId: 'pic', cx: 300, cy: 0, w: 40, h: 30, rotation: 0 },
  ];
  const source = {
    elements,
    paper: { color: '#1d1f23', pattern: 'grid' as const },
    withPaper: true,
    imageHref: (id: string) => (id === 'pic' ? 'data:image/png;base64,AAAA' : null),
    measure,
  };
  const bounds = exportBounds(elements)!;

  it('draws every kind of element, with paper and its pattern', () => {
    const svg = buildSvg(source, bounds);
    expect(svg).toContain(`viewBox="${bounds.minX} ${bounds.minY} `);
    expect(svg).toContain('fill="#1d1f23"');
    expect(svg).toContain('fill="url(#paper)"');
    // Automatic ink is light on dark paper, and a highlighter brightens instead of darkening.
    expect(svg).toContain('fill="#f4f4f6"');
    expect(svg).toContain('mix-blend-mode:screen');
    expect(svg).toContain('rotate(90)');
    expect(svg).toContain('a &lt; b &amp; c');
    expect(svg).toContain('Buy milk');
    expect(svg).toContain('href="data:image/png;base64,AAAA"');
    expect((svg.match(/<path /g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('leaves the paper out for ink only, colouring ink for a light page', () => {
    const svg = buildSvg({ ...source, withPaper: false }, bounds);
    expect(svg).not.toContain('#1d1f23');
    expect(svg).not.toContain('url(#paper)');
    expect(svg).toContain('fill="#1b1b1f"');
    expect(svg).toContain('mix-blend-mode:multiply');
  });
});

describe('backup', () => {
  const picture: SceneElement = {
    id: 'i',
    type: 'image',
    assetId: 'photo-1',
    cx: 0,
    cy: 0,
    w: 10,
    h: 10,
    rotation: 0,
  };

  const wipe = async () => {
    for (const n of await listNotes()) await deleteNote(n.id);
  };

  it('restores notes, folders and pictures into an empty library', async () => {
    await wipe();
    const folder = await createFolder('Trips');
    const note = await createNote('Lisbon', folder.id);
    await putAsset('photo-1', new Blob([new Uint8Array([1, 2, 3, 250])], { type: 'image/png' }));
    await saveNote({ ...note.meta, pinned: true }, [stroke('a'), picture]);
    await createNote('Loose');

    const file = parseBackup(JSON.stringify(await buildBackup()));
    expect(file.kind).toBe('library');
    expect(file.notes).toHaveLength(2);

    await wipe();
    expect(await getAsset('photo-1')).toBeNull();

    const result = await importBackup(file);
    expect(result).toEqual({ added: 2, updated: 0, kept: 0 });
    const back = await loadNote(note.meta.id);
    expect(back?.meta).toMatchObject({ title: 'Lisbon', pinned: true, folderId: folder.id });
    expect(back?.elements).toHaveLength(2);
    const photo = await getAsset('photo-1');
    expect([...new Uint8Array(await photo!.arrayBuffer())]).toEqual([1, 2, 3, 250]);
    // The folder already existed, so it is reused, not doubled.
    expect((await listFolders()).filter((f) => f.name === 'Trips')).toHaveLength(1);
  });

  it('imports a note file picked from the canvas into the library', async () => {
    await wipe();
    const note = await createNote('From the canvas');
    await saveNote(note.meta, [stroke('a')]);
    const blob = await backupBlob([note.meta.id]);
    await wipe();

    const result = await importNoteFile(blob);
    expect(result).toEqual({ added: 1, updated: 0, kept: 0 });
    expect((await listNotes()).map((n) => n.title)).toEqual(['From the canvas']);
    await expect(importNoteFile(new Blob(['not a backup']))).rejects.toThrow(/not a Glassnote backup/);
  });

  it('replaces only older copies when restoring over existing notes', async () => {
    await wipe();
    const a = await createNote('A');
    const b = await createNote('B');
    await saveNote({ ...a.meta, updatedAt: 1000 }, [stroke('old')]);
    await saveNote({ ...b.meta, updatedAt: 1000 }, [stroke('old')]);
    const file = await buildBackup();

    // Since the backup, A was edited here; B is older here than in the file.
    await saveNote({ ...a.meta, updatedAt: 2000 }, [stroke('newer-here')]);
    await saveNote({ ...b.meta, updatedAt: 500 }, []);

    const result = await importBackup(file);
    expect(result).toEqual({ added: 0, updated: 1, kept: 1 });
    expect((await loadNote(a.meta.id))?.elements[0].id).toBe('newer-here');
    expect((await loadNote(b.meta.id))?.elements[0].id).toBe('old');
    expect(describeImport(result)).toBe('1 note updated, 1 note already up to date');
  });

  it('imports a single note file as a separate copy when the note is already here', async () => {
    await wipe();
    const note = await createNote('Shared');
    await saveNote(note.meta, [stroke('a')]);
    const file = await buildBackup([note.meta.id]);
    expect(file.kind).toBe('note');

    expect(await importBackup(file)).toEqual({ added: 1, updated: 0, kept: 0 });
    const all = await listNotes();
    expect(all).toHaveLength(2);
    expect(new Set(all.map((n) => n.id)).size).toBe(2);
  });

  it('refuses files that are not backups', () => {
    expect(() => parseBackup('not json')).toThrow(/not a Glassnote backup/);
    expect(() => parseBackup('{"app":"other","notes":[]}')).toThrow(/not a Glassnote backup/);
    expect(() => parseBackup('{"app":"glassnote","version":2,"notes":[]}')).toThrow(/newer version/);
    expect(() => parseBackup('{"app":"glassnote","version":1,"notes":[{}]}')).toThrow(/damaged/);
  });
});
