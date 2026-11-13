/** Small taps from the phone's vibration motor. Silent where the browser has none. */

import type { Voice } from './inkSound';

let enabled = true;

export function setHaptics(on: boolean): void {
  enabled = on;
  if (!on) writingFeel.stop();
}

export function buzz(ms: number): void {
  if (!enabled) return;
  // Chrome refuses (and logs) every pulse until the page has had a real touch.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Vibration is a nicety; some browsers refuse it.
  }
}

/**
 * The feel of a tip crossing paper fibres. The web can only choose how long a pulse
 * lasts, not how hard, so softness comes from very short pulses and texture from
 * spacing them by distance travelled: grainy tools tick often, felt tips rarely.
 */
export interface Grain {
  /** Screen px the tip travels between ticks. */
  spacing: number;
  /** Length of each tick, in ms. Shorter feels softer. */
  pulse: number;
}

export const GRAINS: Record<Voice, Grain> = {
  pencil: { spacing: 7, pulse: 4 },
  fountain: { spacing: 10, pulse: 3 },
  fineliner: { spacing: 13, pulse: 2 },
  marker: { spacing: 16, pulse: 3 },
  highlighter: { spacing: 20, pulse: 2 },
  eraser: { spacing: 8, pulse: 5 },
};

/** Never closer together than this, so the ticks never blur into a steady buzz. */
export const MIN_GAP_MS = 28;
/** Below this tip speed, in px per ms, the tip is resting or creeping: no ticks. */
export const MIN_SPEED = 0.06;

export interface TickState {
  /** Distance travelled since the last tick, in px. */
  travelled: number;
  /** When the last tick fired, in ms. */
  lastAt: number;
}

/**
 * Adds one movement of the tip and says whether a tick is due. Pure, so it can be tested;
 * the returned state replaces the one passed in.
 */
export function nextTick(
  state: TickState,
  grain: Grain,
  distance: number,
  dt: number,
  now: number,
): { state: TickState; fire: boolean } {
  const speed = dt > 0 ? distance / dt : 0;
  if (speed < MIN_SPEED) return { state, fire: false };
  const travelled = state.travelled + distance;
  if (travelled < grain.spacing || now - state.lastAt < MIN_GAP_MS) {
    // A fast stroke may cover several grains before a tick is allowed; don't save them up.
    return { state: { ...state, travelled: Math.min(travelled, grain.spacing * 2) }, fire: false };
  }
  return { state: { travelled: travelled % grain.spacing, lastAt: now }, fire: true };
}

class WritingFeel {
  private grain: Grain | null = null;
  private state: TickState = { travelled: 0, lastAt: -Infinity };
  private last: { x: number; y: number; t: number } | null = null;

  /** The tip has touched down with this tool; null for touches that write nothing. */
  start(voice: Voice | null, x: number, y: number): void {
    this.grain = enabled && voice ? GRAINS[voice] : null;
    this.state = { travelled: 0, lastAt: -Infinity };
    this.last = { x, y, t: performance.now() };
  }

  move(x: number, y: number): void {
    const { grain, last } = this;
    if (!grain || !last) return;
    const t = performance.now();
    const step = nextTick(this.state, grain, Math.hypot(x - last.x, y - last.y), t - last.t, t);
    this.state = step.state;
    this.last = { x, y, t };
    if (step.fire) buzz(grain.pulse);
  }

  stop(): void {
    this.grain = null;
    this.last = null;
  }
}

export const writingFeel = new WritingFeel();
