/**
 * A live board: the device that has the board open hosts it, and the people it invites
 * join from their own devices. Everything goes through the host, which keeps the one
 * true order of changes and sends each change on to everyone, its author included, so
 * every device ends up the same.
 *
 * Devices are introduced by PeerJS's free public service and then talk directly. Every
 * message is sealed with the key from the invite's code, so the service in between, or
 * anyone without the code, cannot read the board.
 */

import type { Engine } from '@/engine/engine';
import { Guest, type Welcome } from './session/guest';
import { Host } from './session/host';
import { IDLE, liveBoard, setCurrent, setLive, useLive } from './session/store';

export { Guest, type Welcome } from './session/guest';
export { Host } from './session/host';
export { liveBoard, myName, useLive, type LiveState } from './session/store';
export type { Invite, Keep, Person, Rights } from './session/types';

/** Start sharing the board open in this engine; returns the host to make invites with. */
export function startHosting(noteId: string, engine: Engine, flush: () => Promise<void>): Host {
  const board = liveBoard();
  if (board instanceof Host && board.noteId === noteId) return board;
  if (board instanceof Guest) board.leave();
  else board?.end();
  stopHosting();
  const host = new Host(noteId);
  setCurrent(host);
  setLive({ ...IDLE, role: 'host', noteId, stage: 'live' });
  host.publish();
  // The editor already has the board open: follow it now; closing the editor ends the board.
  hostDetach = host.attach(engine, flush);
  host.begin();
  // For poking at from the browser console during development only; never in a build.
  if (import.meta.env.DEV) (window as { __live?: Host | Guest }).__live = host;
  return host;
}

let hostDetach: (() => void) | null = null;

/** The editor closed the board being hosted. */
export function stopHosting(): void {
  hostDetach?.();
  hostDetach = null;
}

/** Join a live board with a code (typed, scanned or from a link). */
export function joinBoard(code: string, onWelcome: (w: Welcome) => void): Guest {
  const board = liveBoard();
  if (board instanceof Guest) board.leave();
  else board?.end();
  const guest = new Guest(code, onWelcome);
  setCurrent(guest);
  if (import.meta.env.DEV) (window as { __live?: Host | Guest }).__live = guest;
  guest.start();
  return guest;
}

/** Back to no board, once its ending has been seen. */
export function clearLive(): void {
  if (!liveBoard()) useLive.setState({ ...IDLE, farewell: useLive.getState().farewell });
}

/** The library has said why the board closed. */
export function clearFarewell(): void {
  if (useLive.getState().farewell) useLive.setState({ farewell: '' });
}
