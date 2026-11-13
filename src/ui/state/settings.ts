import { create } from 'zustand';
import { persist } from 'zustand/middleware';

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

export const PALM_CONTACT: Record<PalmLevel, number> = { off: 0, normal: 90, strict: 60 };

interface Settings {
  sounds: boolean;
  haptics: boolean;
  palm: PalmLevel;
  /** Side controls move to the right, out from under a left hand. */
  leftHanded: boolean;
  /** Neat writing: each stroke and word tidied as it is written. */
  neat: NeatSetting;
  /** The strength the quick switch turns back on. */
  neatLast: Exclude<NeatSetting, 'off'>;
  set(patch: Partial<Omit<Settings, 'set'>>): void;
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      sounds: true,
      haptics: true,
      palm: 'normal',
      leftHanded: false,
      neat: 'off',
      neatLast: 'gentle',
      set: (patch) =>
        set(patch.neat && patch.neat !== 'off' ? { ...patch, neatLast: patch.neat } : patch),
    }),
    { name: 'glassnote.settings' },
  ),
);
