import { create } from 'zustand';
import { setMyHandwriting } from '../../engine/letters/typeset';
import { hasLowercase, loadHandwriting, saveHandwriting, type Handwriting } from '../../store/handwriting';

interface HandwritingState {
  table: Handwriting | null;
  /** Mine can be chosen: the whole lowercase alphabet is written. */
  ready: boolean;
  load(): Promise<void>;
  update(table: Handwriting): void;
}

/** The person's own letters, shared by Settings, the setup sheet and the typesetter. */
export const useHandwriting = create<HandwritingState>()((set) => ({
  table: null,
  ready: false,
  load: async () => {
    const table = await loadHandwriting();
    setMyHandwriting(table);
    set({ table, ready: hasLowercase(table) });
  },
  update: (table) => {
    setMyHandwriting(table);
    set({ table, ready: hasLowercase(table) });
    void saveHandwriting(table).catch((err) => console.error('Could not keep the handwriting', err));
  },
}));
