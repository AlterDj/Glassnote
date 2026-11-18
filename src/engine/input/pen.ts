/**
 * Telling a pen from a finger. Browsers are meant to say `pointerType: 'pen'`, but some
 * Windows set-ups report a Surface Pen as a mouse or as touch. Fingers never report
 * tilt, and a mouse never reports real pressure, so either of those means a pen too.
 */

export interface PointerLike {
  pointerType: string;
  pressure: number;
  tiltX?: number;
  tiltY?: number;
  altitudeAngle?: number;
}

export function looksLikePen(e: PointerLike): boolean {
  if (e.pointerType === 'pen') return true;
  const tilted =
    (e.tiltX ?? 0) !== 0 ||
    (e.tiltY ?? 0) !== 0 ||
    (e.altitudeAngle !== undefined && e.altitudeAngle > 0 && e.altitudeAngle < Math.PI / 2 - 0.01);
  if (tilted) return true;
  // A mouse button reports exactly 0.5 when down; anything else is a pressure sensor.
  return e.pointerType === 'mouse' && e.pressure > 0 && e.pressure !== 0.5;
}

/** What fingers do on this device: decided by pen detection, or chosen with the hand. */
export type FingerMode = 'auto' | 'pan' | 'draw';

/** Whether only the pen draws (fingers move the page). */
export function penOnlyFor(fingers: FingerMode, auto: boolean, penSeen: boolean): boolean {
  if (fingers === 'pan') return true;
  if (fingers === 'draw') return false;
  return auto && penSeen;
}

/** The last thing that touched the screen, for the Settings check. */
export interface InputSample {
  type: string;
  pen: boolean;
  pressure: number;
  tilt: number;
}

let last: InputSample | null = null;
const listeners = new Set<() => void>();

export function noteInput(e: PointerLike): void {
  const tilt = Math.round(Math.hypot(e.tiltX ?? 0, e.tiltY ?? 0));
  const next = { type: e.pointerType || 'unknown', pen: looksLikePen(e), pressure: Math.round(e.pressure * 100) / 100, tilt };
  if (last && last.type === next.type && last.pen === next.pen && last.pressure === next.pressure && last.tilt === next.tilt) return;
  last = next;
  for (const fn of listeners) fn();
}

export const lastInput = {
  get: (): InputSample | null => last,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
