import { AnimatePresence } from 'motion/react';
import type { Dispatch, SetStateAction } from 'react';
import { Sheet } from '@/components/ui/Sheet';
import { HandoffPanel } from '@/features/handoff';
import { LivePanel } from '@/features/live';
import { useSettings } from '@/features/settings';
import { Tutorial } from '@/features/tutorial';
import { Shortcuts } from './Shortcuts';

type Set<T> = Dispatch<SetStateAction<T>>;

export interface ChromeOverlaysProps {
  /** The live board's people, while this note is the board. */
  liveOpen: boolean;
  setLiveOpen: Set<boolean>;
  /** The note being handed to another device. */
  handoffId: string | null;
  setHandoffId: Set<string | null>;
  shortcuts: boolean;
  setShortcuts: Set<boolean>;
  tutorial: boolean;
  setTutorial: Set<boolean>;
}

/** What opens over the note: the live board, handing off, the shortcuts and the tutorial. */
export function ChromeOverlays({
  liveOpen,
  setLiveOpen,
  handoffId,
  setHandoffId,
  shortcuts,
  setShortcuts,
  tutorial,
  setTutorial,
}: ChromeOverlaysProps) {
  return (
    <>
      <AnimatePresence>
        {liveOpen && (
          <Sheet key="live" anchor="left" label="Live board">
            <p className="sheet__label">Live board</p>
            <LivePanel onClose={() => setLiveOpen(false)} />
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {handoffId && (
          <Sheet key="handoff" anchor="left" label="Hand off this note">
            <p className="sheet__label">Hand off this note</p>
            <HandoffPanel noteIds={[handoffId]} onClose={() => setHandoffId(null)} />
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shortcuts && (
          <Shortcuts
            key="shortcuts"
            onClose={() => setShortcuts(false)}
            onTutorial={() => {
              setShortcuts(false);
              setTutorial(true);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {tutorial && (
          <Tutorial
            key="tutorial"
            onClose={() => {
              useSettings.getState().set({ tutorialSeen: true });
              setTutorial(false);
            }}
          />
        )}
      </AnimatePresence>
    </>
  );
}
