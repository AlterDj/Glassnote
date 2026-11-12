import type { NoteMeta } from './db';

export type SortKey = 'edited' | 'created' | 'title';

export const SORTS: { value: SortKey; label: string }[] = [
  { value: 'edited', label: 'Last edited' },
  { value: 'created', label: 'Date created' },
  { value: 'title', label: 'Title' },
];

export interface LibraryQuery {
  /** A folder id, or null for every note. */
  folderId: string | null;
  search: string;
  sort: SortKey;
}

/** The notes to show for a folder, search and sort order. Pinned notes always come first. */
export function arrangeNotes(notes: readonly NoteMeta[], q: LibraryQuery): NoteMeta[] {
  const needle = q.search.trim().toLowerCase();
  const shown = notes.filter(
    (n) =>
      (q.folderId === null || n.folderId === q.folderId) &&
      (needle === '' || n.title.toLowerCase().includes(needle)),
  );
  const order =
    q.sort === 'title'
      ? (a: NoteMeta, b: NoteMeta) =>
          a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }) ||
          b.updatedAt - a.updatedAt
      : q.sort === 'created'
        ? (a: NoteMeta, b: NoteMeta) => b.createdAt - a.createdAt
        : (a: NoteMeta, b: NoteMeta) => b.updatedAt - a.updatedAt;
  return shown.sort((a, b) => Number(b.pinned) - Number(a.pinned) || order(a, b));
}

/** A short, human date: the time today, "Yesterday", then a day and month, then with the year. */
export function formatWhen(timestamp: number, now = Date.now(), locale?: string): string {
  const then = new Date(timestamp);
  const today = new Date(now);
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (timestamp >= startOfToday) {
    return then.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' });
  }
  if (timestamp >= startOfToday - 86_400_000) return 'Yesterday';
  return then.toLocaleDateString(
    locale,
    then.getFullYear() === today.getFullYear()
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  );
}
