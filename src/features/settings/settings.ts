import type { Orientation, PageFlow, PageSize, PageTemplate } from '@/engine/pageSetup';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { BarrelAction } from '@/engine/engine';
import type { FingerMode } from '@/engine/input/pen';
import type { LetterLang } from '@/engine/letters/recognize';
import type { LetterStyle } from '@/engine/letters/typeset';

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

/** Which languages writing is read in; Both weighs English and German readings together. */
export type LetterLangSetting = LetterLang | 'both';

export const LETTER_LANGS: { value: LetterLangSetting; label: string }[] = [
  { value: 'both', label: 'Both' },
  { value: 'en', label: 'English' },
  { value: 'de', label: 'Deutsch' },
];

/** My words as typed (comma, semicolon or new line between them) to a clean list. */
export function parseMyWords(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const w = raw.trim().replace(/\s+/g, '');
    if (w && !out.some((o) => o.toLocaleLowerCase('de') === w.toLocaleLowerCase('de'))) out.push(w);
  }
  return out;
}

export const LETTER_STYLES: { value: LetterStyle; label: string }[] = [
  { value: 'print', label: 'Print' },
  { value: 'script', label: 'Script' },
  { value: 'mine', label: 'Mine' },
];

export const BARREL_ACTIONS: { value: BarrelAction; label: string }[] = [
  { value: 'eraser', label: 'Eraser' },
  { value: 'lasso', label: 'Lasso' },
  { value: 'undo', label: 'Undo' },
];

export const browserLang = (): LetterLang =>
  typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('de') ? 'de' : 'en';

/** Glass and motion: Auto picks Light on devices where blur makes things slow. */
export type EffectsSetting = 'auto' | 'full' | 'light';

export const EFFECTS: { value: EffectsSetting; label: string }[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'full', label: 'Full' },
  { value: 'light', label: 'Light' },
];

/** Spelling and grammar for typed text: off, or which English it checks against. */
export type SpellingSetting = 'off' | 'us' | 'uk';

export const SPELLING_OPTIONS: { value: SpellingSetting; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'us', label: 'US English' },
  { value: 'uk', label: 'UK English' },
];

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
  lettersLang: LetterLangSetting;
  /** Names and words to keep exactly as spelled, as typed in Settings. */
  myWords: string;
  letterStyle: LetterStyle;
  /** Letters lean and stretch like the word as it was written. */
  matchStyle: boolean;
  /** Pen mode turns on by itself when an active pen is used. */
  stylusAuto: boolean;
  /** An active pen has been used on this device. */
  penSeen: boolean;
  barrelAction: BarrelAction;
  /** What fingers do with a pen around: Auto follows pen detection; the hand button picks. */
  fingers: FingerMode;
  /** The pen mode notice has been shown. */
  penNoticeSeen: boolean;
  /** Three-finger swipes: up types, left/right undo/redo, down hides the controls. */
  threeFinger: boolean;
  /** A quick scratch over writing erases it. */
  scribble: boolean;
  effects: EffectsSetting;
  /** The live readout of what the touchscreen reports, for tuning on a device. */
  showReadout: boolean;
  /** The tutorial was opened or its invitation put away. */
  tutorialSeen: boolean;
  /** The date of the newest release in What's new when it was last opened ('' if never). */
  whatsNewSeen: string;
  /** New notes start as an endless canvas or as pages (class mode), and at what size. */
  newNotes: 'ask' | 'canvas' | 'pages';
  /** A pen pressing less than this (0 to 0.4) counts as lifted. */
  penLift: number;
  newPageSize: PageSize;
  newPageOrientation: Orientation;
  newPagePattern: 'ruled' | 'grid' | 'dots' | 'blank';
  newPageTemplate: PageTemplate;
  newPageFlow: PageFlow;
  /** The pages panel beside the pages on wide screens is open. */
  pagePanel: boolean;
  /** The properties panel stays out on roomy screens (it can be folded away). */
  propsPanel: boolean;
  /** Moving and stretching snap to other things, with guides. */
  snap: boolean;
  /** What others see this person called on a live board; empty for the device's kind. */
  myName: string;
  /** Spelling and grammar check for typed text. Off until chosen: its checker is a 20 MB download. */
  spelling: SpellingSetting;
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
      lettersLang: 'both',
      myWords: '',
      letterStyle: 'print',
      matchStyle: true,
      stylusAuto: true,
      penSeen: false,
      barrelAction: 'eraser',
      fingers: 'auto',
      penNoticeSeen: false,
      threeFinger: true,
      scribble: true,
      effects: 'auto',
      showReadout: false,
      tutorialSeen: false,
      whatsNewSeen: '',
      newNotes: 'ask',
      penLift: 0.02,
      newPageSize: 'A4',
      newPageOrientation: 'portrait',
      newPagePattern: 'ruled',
      newPageTemplate: 'plain',
      newPageFlow: 'scroll',
      pagePanel: true,
      propsPanel: true,
      snap: true,
      myName: '',
      spelling: 'off',
      set: (patch) => set(patch.neat && patch.neat !== 'off' ? { ...patch, neatLast: patch.neat } : patch),
    }),
    { name: 'glassnote.settings' },
  ),
);
