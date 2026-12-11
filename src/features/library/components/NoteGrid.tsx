import { AnimatePresence } from 'motion/react';
import type { ChangeMarks } from '@/features/handoff';
import type { NoteMeta } from '@/lib/storage/db';
import { Card } from './NoteCard';

interface NoteGridProps {
  /** The notes to show; null while they load. */
  shown: NoteMeta[] | null;
  thumbs: Record<string, string>;
  changed: Record<string, ChangeMarks>;
  search: string;
  /** How many notes there are in all, to tell an empty library from an empty folder. */
  total: number;
  /** The account's notes are on their way to this device. */
  arriving: boolean;
  onOpen(id: string, from: DOMRect): void;
  onMenu(id: string): void;
}

/** The notes as cards, or what to do when there are none. */
export function NoteGrid({ shown, thumbs, changed, search, total, arriving, onOpen, onMenu }: NoteGridProps) {
  const searching = search.trim() !== '';
  if (shown !== null && total === 0 && arriving && !searching) {
    return (
      <div className="library__empty" role="status">
        <p className="hint__title">Getting your notes…</p>
        <p className="hint__body">They are coming from your account, the newest first.</p>
      </div>
    );
  }
  if (shown !== null && shown.length === 0) {
    return (
      <div className="library__empty">
        <p className="hint__title">
          {searching ? 'Nothing found' : total === 0 ? 'No notes yet' : 'This folder is empty'}
        </p>
        <p className="hint__body">
          {searching ? `No title contains “${search.trim()}”.` : 'Tap New note to start writing.'}
        </p>
      </div>
    );
  }
  return (
    <ul className="grid">
      <AnimatePresence mode="popLayout" initial={false}>
        {(shown ?? []).map((n) => (
          <Card
            key={n.id}
            note={n}
            thumb={thumbs[n.id]}
            changedOn={changed[n.id]?.from}
            onOpen={(rect) => onOpen(n.id, rect)}
            onMenu={() => onMenu(n.id)}
          />
        ))}
      </AnimatePresence>
    </ul>
  );
}
