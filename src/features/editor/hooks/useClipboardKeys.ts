import { useEffect, type RefObject } from 'react';
import { stashFor } from '@/engine/clipboard';
import type { Engine } from '@/engine/engine';
import type { MenuAt } from '../components/ContextMenu';
import { fromPasteEvent, isEmpty, type Pasted } from '../paste';

export function useClipboardKeys(
  engine: Engine,
  pasteAtRef: RefObject<MenuAt | null>,
  pasteDataRef: RefObject<((data: Pasted, at?: { x: number; y: number }) => void) | null>,
) {
  // Pictures, tables and text can also be pasted straight in with the keyboard, and
  // things on the page copied, cut and pasted back.
  useEffect(() => {
    const typing = () => {
      // Typing somewhere: the clipboard is for that. (The paste box handles its own.)
      const target = document.activeElement;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return true;
      return target instanceof HTMLElement && target.isContentEditable;
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing()) return;
      const own = stashFor(e.clipboardData?.getData('text/plain'));
      if (own) {
        e.preventDefault();
        engine.pasteElements(own, pasteAtRef.current ?? undefined);
        return;
      }
      const data = fromPasteEvent(e.clipboardData);
      if (isEmpty(data)) return;
      e.preventDefault();
      pasteDataRef.current?.(data, pasteAtRef.current ?? undefined);
    };
    const onCopy = (e: ClipboardEvent) => {
      if (typing() || window.getSelection()?.toString()) return;
      const text = engine.copySelection(e.type === 'cut');
      if (text === null) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', text);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
    };
  }, [engine, pasteAtRef, pasteDataRef]);
}
