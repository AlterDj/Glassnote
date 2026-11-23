/** What a live board is made of, and the messages that pass between devices. */

import { type SceneElement } from '@/engine/types';
import { type NoteMeta } from '@/lib/storage/db';
import { type Change } from '@/engine/sync';

/** What an invited person may do. */
export type Rights = 'edit' | 'view';
/** What an invited person keeps: a copy in their library, or nothing once it ends. */
export type Keep = 'copy' | 'live';

export interface Person {
  id: string;
  name: string;
  color: string;
  rights: Rights;
  host?: boolean;
}

/** An invite the host made: its code, and what joining with it allows. */
export interface Invite {
  id: string;
  code: string;
  qrText: string;
  rights: Rights;
  keep: Keep;
  /** Ready to be joined (the introduction service has it). */
  ready: boolean;
  error?: string;
}

export type Msg =
  | { t: 'join'; name: string }
  | {
      t: 'welcome';
      you: string;
      rights: Rights;
      keep: Keep;
      meta: NoteMeta;
      elements: SceneElement[];
      people: Person[];
    }
  | { t: 'change'; from: string; c: Change }
  | { t: 'need'; ids: string[] }
  | { t: 'asset'; id: string; type: string; data: string }
  | { t: 'people'; people: Person[] }
  | { t: 'removed' }
  | { t: 'end' }
  | { t: 'leave' }
  /** The host is still there; sent every few seconds. */
  | { t: 'ping' }
  /** What someone is drawing right now (null once done). */
  | { t: 'ink'; from: string; el: SceneElement | null }
  /** Where someone points (null once their pointer leaves the board). */
  | { t: 'cursor'; from: string; x: number | null; y: number | null };

export type Presence = Extract<Msg, { t: 'ink' } | { t: 'cursor' }>;
