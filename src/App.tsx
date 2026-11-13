import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { setHaptics } from './audio/haptics';
import { inkSound } from './audio/inkSound';
import { useSettings } from './ui/state/settings';
import { blankNote, loadNote, requestPersistence, startUp, type LoadedNote } from './store/db';
import { Editor } from './ui/Editor/Editor';
import { Library } from './ui/Library/Library';

type View =
  | { kind: 'loading' }
  | { kind: 'library' }
  | { kind: 'editor'; note: LoadedNote; unsaved: boolean };

/** Remembers which note was open, so a tab that Android killed comes back to it. */
const RESUME_KEY = 'glassnote.open';

function remember(id: string | null): void {
  try {
    if (id) localStorage.setItem(RESUME_KEY, id);
    else localStorage.removeItem(RESUME_KEY);
  } catch {
    // Storage is blocked; the app simply starts in the library next time.
  }
}

function remembered(): string | null {
  try {
    return localStorage.getItem(RESUME_KEY);
  } catch {
    return null;
  }
}

const SCREEN_SPRING = { type: 'spring', stiffness: 330, damping: 34 } as const;
const OPEN = 'inset(0px 0px 0px 0px round 0px)';

/**
 * The part of the screen a note unfolds from and folds back into: its card in the library.
 * A clip, not a scale, so nothing inside the note is ever measured at the wrong size.
 */
function clipFrom(rect: DOMRect | undefined): string {
  if (!rect) return 'inset(42% 30% 42% 30% round 28px)';
  const right = Math.max(0, window.innerWidth - rect.right);
  const bottom = Math.max(0, window.innerHeight - rect.bottom);
  const radius = Math.min(28, rect.height / 2);
  return `inset(${Math.max(0, rect.top)}px ${right}px ${bottom}px ${Math.max(0, rect.left)}px round ${radius}px)`;
}

export function App() {
  const [view, setView] = useState<View>({ kind: 'loading' });
  // Where on screen the open note came from; it closes back to the same place.
  const [origin, setOrigin] = useState(() => clipFrom(undefined));
  const viewRef = useRef(view);
  viewRef.current = view;
  /** Set by the editor: saves the note and its thumbnail before the screen changes. */
  const leaveRef = useRef<(() => Promise<void>) | null>(null);
  /** True while the browser history holds an entry for the open note. */
  const pushed = useRef(false);

  const show = useCallback((note: LoadedNote, unsaved = false) => {
    if (!unsaved) {
      remember(note.meta.id);
      if (!pushed.current) {
        try {
          history.pushState({ glassnote: 'note' }, '');
          pushed.current = true;
        } catch {
          // Some embedded views forbid history changes; the on-screen back button still works.
        }
      }
    }
    setView({ kind: 'editor', note, unsaved });
  }, []);

  const toLibrary = useCallback(async () => {
    if (viewRef.current.kind !== 'editor') return;
    const leave = leaveRef.current;
    leaveRef.current = null;
    await leave?.();
    remember(null);
    setView({ kind: 'library' });
  }, []);

  useEffect(() => {
    let alive = true;
    requestPersistence();
    startUp(remembered())
      .then((note) => {
        if (!alive) return;
        if (note) show(note);
        else setView({ kind: 'library' });
      })
      .catch((err) => {
        // Private windows and some embedded views block storage. Writing still works;
        // it just cannot be kept, and the editor says so.
        console.error('Storage is unavailable; this note will not be saved', err);
        if (alive) show(blankNote(), true);
      });
    return () => {
      alive = false;
    };
  }, [show]);

  const { sounds, haptics, leftHanded } = useSettings();
  useEffect(() => setHaptics(haptics), [haptics]);
  useEffect(() => inkSound.setEnabled(sounds), [sounds]);
  useEffect(() => {
    document.documentElement.dataset.hand = leftHanded ? 'left' : 'right';
  }, [leftHanded]);

  // Sound may only start once the page has been touched, so wake it on the first lift.
  useEffect(() => {
    const wake = () => inkSound.unlock();
    window.addEventListener('pointerup', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('pointerup', wake);
      window.removeEventListener('keydown', wake);
    };
  }, []);

  // The system back gesture closes the open note.
  useEffect(() => {
    const onPop = () => {
      pushed.current = false;
      void toLibrary();
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [toLibrary]);

  const back = useCallback(() => {
    if (!pushed.current) return void toLibrary();
    history.back();
    // If the browser swallowed the navigation, close the note anyway.
    setTimeout(() => {
      if (pushed.current) {
        pushed.current = false;
        void toLibrary();
      }
    }, 350);
  }, [toLibrary]);

  const open = useCallback(
    async (id: string, from?: DOMRect) => {
      const note = await loadNote(id);
      if (!note) return;
      setOrigin(clipFrom(from));
      show(note);
    },
    [show],
  );

  // The page background already matches the paper, so there is nothing to show while loading.
  return (
    <AnimatePresence initial={false}>
      {view.kind === 'library' && (
        <motion.div
          key="library"
          className="screen"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22 }}
        >
          <Library onOpen={open} />
        </motion.div>
      )}
      {view.kind === 'editor' && (
        <motion.div
          key={view.note.meta.id}
          className="screen screen--note"
          initial={{ clipPath: origin, opacity: 0 }}
          animate={{
            clipPath: OPEN,
            opacity: 1,
            // Once open, the note is not clipped at all, so the canvas draws at full speed.
            transitionEnd: { clipPath: 'none' },
          }}
          exit={{
            clipPath: [OPEN, origin],
            opacity: [1, 1, 0],
            transition: { clipPath: SCREEN_SPRING, opacity: { duration: 0.3, times: [0, 0.6, 1] } },
          }}
          transition={{ clipPath: SCREEN_SPRING, opacity: { duration: 0.12 } }}
        >
          <Editor
            note={view.note}
            unsaved={view.unsaved}
            onBack={view.unsaved ? undefined : back}
            leaveRef={leaveRef}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
