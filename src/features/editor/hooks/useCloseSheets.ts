import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { Engine } from '@/engine/engine';
import type { ChromeSheet } from '../components/MainMenu';
import type { MenuAt } from '../components/ContextMenu';

type Set<T> = Dispatch<SetStateAction<T>>;

export interface CloseSheetsOptions {
  setSheet: Set<ChromeSheet | null>;
  setMenuOpen: Set<boolean>;
  setPropsOpen: Set<boolean>;
  roomyRef: RefObject<boolean>;
  pasteAtRef: RefObject<MenuAt | null>;
  setPasteAt: Set<MenuAt | null>;
  setPasteBox: Set<boolean>;
}

/** Touching the canvas, or pressing Escape, puts any open sheet away. */
export function useCloseSheets(engine: Engine, o: CloseSheetsOptions) {
  const { setSheet, setMenuOpen, setPropsOpen, roomyRef, pasteAtRef, setPasteAt, setPasteBox } = o;
  useEffect(() => {
    const close = () => {
      setSheet(null);
      setMenuOpen(false);
      if (!roomyRef.current) setPropsOpen(false);
      // The Paste menu goes too.
      if (pasteAtRef.current) {
        setPasteAt(null);
        setPasteBox(false);
        engine.dismissPasteMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onCanvas = () => {
      close();
      // Touching the page also finishes typing a title.
      const focused = document.activeElement;
      if (focused instanceof HTMLInputElement) focused.blur();
    };
    engine.host.addEventListener('pointerdown', onCanvas);
    window.addEventListener('keydown', onKey);
    return () => {
      engine.host.removeEventListener('pointerdown', onCanvas);
      window.removeEventListener('keydown', onKey);
    };
  }, [engine, setSheet, setMenuOpen, setPropsOpen, roomyRef, pasteAtRef, setPasteAt, setPasteBox]);
}
