import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { shortcutFor, type ToolKey } from '@/engine/input/shortcuts';

export function useToolKeys(
  pickToolRef: RefObject<(tool: ToolKey) => void>,
  setShortcuts: Dispatch<SetStateAction<boolean>>,
) {
  // Tools by their letters, and "?" for the shortcuts. (The engine does the rest.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const cut = shortcutFor(e);
      if (!cut) return;
      if (cut.kind === 'help') {
        e.preventDefault();
        setShortcuts((open) => !open);
        return;
      }
      if (cut.kind !== 'tool') return;
      e.preventDefault();
      pickToolRef.current(cut.tool);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pickToolRef, setShortcuts]);
}
