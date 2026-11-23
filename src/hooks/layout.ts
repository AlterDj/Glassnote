import { useSyncExternalStore } from 'react';

/** A media query's answer, kept up to date. */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = matchMedia(query);
      m.addEventListener('change', fn);
      return () => m.removeEventListener('change', fn);
    },
    () => matchMedia(query).matches,
  );
}

/**
 * Room for panels beside the page: a tablet or a computer, but not a phone turned on its
 * side (wide, yet far too short to give any of its height away).
 */
export const ROOMY = '(min-width: 900px) and (min-height: 600px)';
/** A phone held upright: the toolbar fills the top, and the menu moves to the bottom. */
export const COMPACT = '(max-width: 599px)';

export const useRoomy = () => useMedia(ROOMY);
export const useCompact = () => useMedia(COMPACT);

/** The width the properties and pages panels keep beside the page on roomy screens. */
export const PROPS_WIDTH = 232;
export const PAGE_PANEL_WIDTH = 116;
