import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BarrelAction } from '../../engine/engine';
import type { LetterLang } from '../../engine/letters/recognize';
import type { LetterStyle } from '../../engine/letters/typeset';

export type PalmLevel = 'off' | 'normal' | 'strict';

export const PALM_LEVELS: { value: PalmLevel; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'normal', label: 'Normal' },
  { value: 'strict', label: 'Strict' },
];

/**
 * A touch whose contact patch is at least this many px across is taken for a palm.
 * A stylus tip or fingertip reports roughly 20–50; the side of a hand far more.
 */
export type NeatSetting = 'off' | 'gentle' | 'strong';

export const NEAT_LEVELS: { value: NeatSetting; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'gentle', label: 'Gentle' },
  { value: 'strong', label: 'Strong' },
];

export const LETTER_LANGS: { value: LetterLang; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
];

export const LETTER_STYLES: { value: LetterStyle; label: string }[] = [
  { value: 'print', label: 'Print' },
  { value: 'script', label: 'Script' },
];

export const BARREL_ACTIONS: { value: BarrelAction; label: string }[] = [
  { value: 'eraser', label: 'Eraser' },
  { value: 'lasso', label: 'Lasso' },
  { value: 'undo', label: 'Undo' },
];

const browserLang = (): LetterLang =>
  typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

export const PALM_CONTACT: Record<PalmLevel, number> = { off: 0, normal: 90, strict: 60 };

interface Settings {
  palm: PalmLevel;
  /** Side controls move to the right, out from under a left hand. */
  leftHanded: boolean;
  /** Neat writing: each stroke and word tidied as it is written. */
  neat: NeatSetting;
  /** The strength the quick switch turns back on. */
  neatLast: Exclude<NeatSetting, 'off'>;
  /** Write as letters: each word is read and redrawn in a handwriting font. */
  letters: boolean;
  lettersLang: LetterLang;
  letterStyle: LetterStyle;
  /** Pen mode turns on by itself when an active pen is used. */
  stylusAuto: boolean;
  /** An active pen has been used on this device. */
  penSeen: boolean;
  barrelAction: BarrelAction;
  set(patch: Partial<Omit<Settings, 'set'>>): void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      palm: 'normal',
      leftHanded: false,
      neat: 'off',
      neatLast: 'gentle',
      letters: false,
      lettersLang: browserLang(),
      letterStyle: 'print',
      stylusAuto: true,
      penSeen: false,
      barrelAction: 'eraser',
      // Neat writing and writing as letters are two ways of tidying: only one at a time.
      set: (patch) => {
        const next: Partial<Settings> = { ...patch };
        if (patch.neat && patch.neat !== 'off') {
          next.neatLast = patch.neat;
          next.letters = false;
        }
        if (patch.letters) next.neat = 'off';
        set(next);
      },
    }),
    { name: 'glassnote.settings' },
  ),
);
