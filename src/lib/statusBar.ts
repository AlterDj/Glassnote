import { useEffect, useState } from 'react';

/** The library's desk colours, which the phone's status bar takes on in the library. */
export const DESK_LIGHT = '#f1f1ed';
export const DESK_DARK = '#121315';

const QUERY = '(prefers-color-scheme: dark)';

/** Whether the phone is set to dark mode. False where the browser cannot say. */
export function systemDark(): boolean {
  return typeof matchMedia === 'function' && matchMedia(QUERY).matches;
}

/** Follows the phone's light or dark setting, live. */
export function useSystemDark(): boolean {
  const [dark, setDark] = useState(systemDark);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(QUERY);
    const on = () => setDark(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark;
}

let meta: HTMLMetaElement | null = null;

/**
 * Colours the phone's status bar to match what is under it; the browser then picks
 * light or dark icons for it. The page starts with one tag per system theme for the
 * first paint; the first call swaps those for a single tag that follows the screen.
 */
export function setStatusBar(color: string): void {
  if (typeof document === 'undefined') return;
  if (!meta) {
    for (const old of document.querySelectorAll('meta[name="theme-color"]')) old.remove();
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  if (meta.content !== color) meta.content = color;
}
