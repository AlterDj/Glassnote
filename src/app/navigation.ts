/** What the app keeps and reads in the address and storage, to know where to start. */
import { handoffLink, type OpenedLink } from '@/features/handoff';

/** Remembers which note was open, so a tab that Android killed comes back to it. */
const RESUME_KEY = 'glassnote.open';

export function remember(id: string | null): void {
  try {
    if (id) localStorage.setItem(RESUME_KEY, id);
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    // Storage is blocked; the app simply starts in the library next time.
  }
}

export function remembered(): string | null {
  try {
    return localStorage.getItem(RESUME_KEY);
  } catch {
    return null;
  }
}

/**
 * The handoff link the app was opened with (`#receive=…` or `#send=…`), taken out of
 * the address so it stays in neither the address bar nor the history.
 */
export function takeHandoffLink(): OpenedLink | null {
  try {
    const { kind, code } = handoffLink(location.hash);
    if (!kind) return null;
    history.replaceState(history.state, '', location.pathname + location.search);
    return code ? { kind, code } : null;
  } catch {
    return null;
  }
}
