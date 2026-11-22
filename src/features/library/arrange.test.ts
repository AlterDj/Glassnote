import { describe, expect, it } from 'vitest';
import { arrangeNotes, formatWhen } from './arrange';

describe('arranging the library', () => {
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
