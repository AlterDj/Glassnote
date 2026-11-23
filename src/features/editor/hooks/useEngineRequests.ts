import { useEffect, type Dispatch, type RefObject, type SetStateAction } from 'react';
import type { Engine } from '@/engine/engine';
import type { Paper } from '@/engine/types';
import { useSettings } from '@/features/settings';
import type { ChromeSheet } from '../components/MainMenu';
import type { MenuAt } from '../components/ContextMenu';
import { useTools } from '../tools';

type Set<T> = Dispatch<SetStateAction<T>>;

export interface EngineRequestHandlers {
  say: (text: string, ms?: number) => void;
  onPaper: (paper: Paper) => void;
  setFocus: Set<boolean>;
  setSheet: Set<ChromeSheet | null>;
  setOutside: Set<boolean>;
  setFrameName: Set<{ id: string; name: string } | null>;
  setHeaderPage: Set<number | null>;
  setPasteBox: Set<boolean>;
  setPasteAt: Set<MenuAt | null>;
  setPropsOpen: Set<boolean>;
  roomyRef: RefObject<boolean>;
}

/** What the engine asks of the chrome around it: a tool change, a sheet, a word on the status line. */
export function useEngineRequests(engine: Engine, h: EngineRequestHandlers) {
  const {
    say,
    onPaper,
    setFocus,
    setSheet,
    setOutside,
    setFrameName,
    setHeaderPage,
    setPasteBox,
    setPasteAt,
    setPropsOpen,
    roomyRef,
  } = h;
  // The engine can ask for a tool change: something got selected, or a note was placed.
  useEffect(
    () =>
      engine.onRequest((req) => {
        if (req === 'pen-detected') {
          const st = useSettings.getState();
          st.set({ penSeen: true, penNoticeSeen: true });
          if (!st.penNoticeSeen && st.fingers === 'auto') {
            say('Pen mode: fingers move the page. Tap the hand to change.', 5000);
          }
          return;
        }
        if (req === 'focus') {
          setFocus((f) => !f);
          setSheet(null);
          return;
        }
        if (req === 'paper') {
          onPaper(engine.currentPaper());
          return;
        }
        if (req === 'pages-outside') {
          setOutside(true);
          return;
        }
        if (req === 'frame-name') {
          setFrameName(engine.frameToRename());
          return;
        }
        if (req === 'header-edit') {
          setHeaderPage(engine.headerToEdit());
          return;
        }
        if (req === 'context-menu') {
          const at = engine.menuPoint();
          setPasteBox(false);
          setPasteAt(at ? { ...at } : null);
          return;
        }
        if (req === 'letters-offline') {
          say("Couldn't reach the handwriting reader; your writing stays as ink", 4500);
          return;
        }
        const t = useTools.getState();
        /** Its options come out with it: on a phone the panel opens; elsewhere it unfolds. */
        const showOptions = () => {
          if (roomyRef.current) useSettings.getState().set({ propsPanel: true });
          else setPropsOpen(true);
        };
        if (req === 'use-lasso') {
          t.setActive('lasso');
        } else if (req === 'created') {
          // Pasted things, pictures and tables are picked at once, with Select in hand.
          t.setActive('lasso');
          showOptions();
        } else if (req === 'placed') {
          // Made with a tool: picked at once with Select in hand, as in Excalidraw. A locked
          // tool stays for the next one; writing tools (text from a three-finger swipe) stay too.
          const making = t.active === 'add' || t.active === 'frame';
          const writing = t.active === 'pen' || t.active === 'highlighter';
          if (writing || (making && t.lockTool)) {
            engine.clearSelection();
          } else {
            t.setActive('lasso');
            showOptions();
          }
        }
        setSheet(null);
      }),
    [
      engine,
      onPaper,
      say,
      setFocus,
      setSheet,
      setOutside,
      setFrameName,
      setHeaderPage,
      setPasteBox,
      setPasteAt,
      setPropsOpen,
      roomyRef,
    ],
  );
}
