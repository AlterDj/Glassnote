import { useEffect, useState } from 'react';
import type { Engine } from '@/engine/engine';
import { clearMarks, marksFor } from '@/features/handoff';

/**
 * Changes another device made to this note, outlined on the canvas until cleared: how
 * many there are and from where, stepping from one to the next, and clearing them.
 */
export function useChangeMarks(engine: Engine, noteId: string | undefined) {
  const [changes, setChanges] = useState<{ from: string; count: number } | null>(null);
  const [changeAt, setChangeAt] = useState(-1);

  useEffect(() => {
    if (!noteId) return;
    let alive = true;
    void marksFor(noteId).then((m) => {
      if (!alive || !m) return;
      engine.setMarks(m);
      const count = engine.markCount();
      if (count) setChanges({ from: m.from, count });
    });
    return () => {
      alive = false;
    };
  }, [engine, noteId]);

  const stepChange = (dir: 1 | -1) => {
    if (!changes) return;
    const n = changes.count;
    const i = changeAt < 0 ? (dir > 0 ? 0 : n - 1) : (changeAt + dir + n) % n;
    setChangeAt(i);
    engine.goToMark(i);
  };

  const clearChanges = () => {
    engine.setMarks(null);
    setChanges(null);
    setChangeAt(-1);
    if (noteId) void clearMarks([noteId]);
  };

  return { changes, changeAt, stepChange, clearChanges };
}
