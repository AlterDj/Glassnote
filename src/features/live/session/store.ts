/** Where the live board stands, for the screens; and the one board on this device. */

import type { Invite, Keep, Person, Rights } from './types';
import { create } from 'zustand';
import { deviceName } from '@/features/handoff';
import { useSettings } from '@/features/settings';
import type { Host } from './host';
import type { Guest } from './guest';

/** Where a live board stands, for the screens. */
export interface LiveState {
  role: 'host' | 'guest' | null;
  /** The note being shared. */
  noteId: string | null;
  /** This device's rights on the board (the host can always edit). */
  rights: Rights;
  /** For a guest: whether the board is kept here afterwards. */
  keep: Keep;
  people: Person[];
  /** For the host: the invites made so far. */
  invites: Invite[];
  stage: 'idle' | 'connecting' | 'live' | 'ended' | 'removed' | 'error';
  /** What happened, in a sentence, for ended, removed and error. */
  message: string;
  /** Said once in the library after a guest was taken out of a board that ended. */
  farewell: string;
}

export const IDLE: LiveState = {
  role: null,
  noteId: null,
  rights: 'edit',
  keep: 'copy',
  people: [],
  invites: [],
  stage: 'idle',
  message: '',
  farewell: '',
};

export const useLive = create<LiveState>(() => IDLE);

export const setLive = (patch: Partial<LiveState>) => useLive.setState(patch);

/** This person's name on a live board: the one chosen, else the kind of device. */
export function myName(): string {
  const chosen = useSettings.getState().myName.trim();
  if (chosen) return chosen;
  const kind = deviceName();
  return kind.charAt(0).toUpperCase() + kind.slice(1);
}

let current: Host | Guest | null = null;

/** The live board this device is on, if any. */
export const liveBoard = (): Host | Guest | null => current;

/** This board is now the one on this device. */
export function setCurrent(board: Host | Guest | null): void {
  current = board;
}

/** A board that ended lets go of being the one on this device. */
export function releaseCurrent(board: Host | Guest): void {
  if (current === board) current = null;
}
