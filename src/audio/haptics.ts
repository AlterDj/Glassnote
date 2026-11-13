/** Small taps from the phone's vibration motor. Silent where the browser has none. */

let enabled = true;

export function setHaptics(on: boolean): void {
  enabled = on;
}

export function buzz(ms: number): void {
  if (!enabled) return;
  try {
    navigator.vibrate?.(ms);
  } catch {
    // Vibration is a nicety; some browsers refuse it.
  }
}
