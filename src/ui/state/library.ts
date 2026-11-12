import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SortKey } from '../../store/library';

interface LibraryPrefs {
  sort: SortKey;
  /** The folder being looked at, or null for all notes. */
  folderId: string | null;
  setSort(sort: SortKey): void;
  setFolder(folderId: string | null): void;
}

export const useLibraryPrefs = create<LibraryPrefs>()(
  persist(
    (set) => ({
      sort: 'edited',
      folderId: null,
      setSort: (sort) => set({ sort }),
      setFolder: (folderId) => set({ folderId }),
    }),
    { name: 'glassnote.library' },
  ),
);
