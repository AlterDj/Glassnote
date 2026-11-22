import { AnimatePresence, motion, MotionConfig } from 'motion/react';
import { useEffectsMode } from '@/hooks/effects';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useHandwriting } from '@/features/handwriting/state';
import { useSettings } from '@/features/settings/settings';
import { blankNote, loadNote, requestPersistence, startUp, type LoadedNote } from '@/lib/storage/db';
import { Editor } from '@/features/editor/components/Editor';
import { Library } from '@/features/library/components/Library';
import { handoffLink, type OpenedLink } from '@/features/handoff/seal';

type View =
  | { kind: 'loading' }
  | { kind: 'library' }
  | { kind: 'editor'; note: LoadedNote; unsaved: boolean; temporary?: boolean };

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

/**
 * The handoff link the app was opened with (`#receive=…` or `#send=…`), taken out of
 * the address so it stays in neither the address bar nor the history.
 */
function takeHandoffLink(): OpenedLink | null {
  try {
    const { kind, code } = handoffLink(location.hash);
    if (!kind) return null;
    history.replaceState(history.state, '', location.pathname + location.search);
    return code ? { kind, code } : null;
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
  /** A handoff link that opened the app, waiting for the library to take it up. */
  const [link, setLink] = useState<OpenedLink | null>(() => takeHandoffLink());
  const receiving = useRef(link !== null);
  // Where on screen the open note came from; it closes back to the same place.
  const [origin, setOrigin] = useState(() => clipFrom(undefined));
  const viewRef = useRef(view);
  viewRef.current = view;
  /** Set by the editor: saves the note and its thumbnail before the screen changes. */
  const leaveRef = useRef<(() => Promise<void>) | null>(null);
  /** True while the browser history holds an entry for the open note. */
  const pushed = useRef(false);

  const show = useCallback((note: LoadedNote, unsaved = false, temporary = false) => {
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
    setView({ kind: 'editor', note, unsaved, temporary });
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
    // Opened by a handoff link: the library, where the notes will land.
    startUp(receiving.current ? null : remembered())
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

  const { leftHanded } = useSettings();
  // The person's own letters, for Write as letters, are loaded once at the start.
  useEffect(
    () =>
      void useHandwriting
        .getState()
        .load()
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    document.documentElement.dataset.hand = leftHanded ? 'left' : 'right';
  }, [leftHanded]);

  // A handoff link opened while the app was already open.
  useEffect(() => {
    const onHash = () => {
      const opened = takeHandoffLink();
      if (!opened) return;
      setLink(opened);
      if (viewRef.current.kind === 'editor') void toLibrary();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [toLibrary]);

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
  // Light effects: no blur, and animations that only fade, for slower devices.
  const effects = useEffectsMode();

  return (
    <MotionConfig reducedMotion={effects === 'light' ? 'always' : 'user'}>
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
            <Library
              onOpen={open}
              link={link}
              onLink={() => setLink(null)}
              onOpenLive={(note) => {
                setOrigin(clipFrom(undefined));
                show(note, true, true);
              }}
            />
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
              temporary={view.temporary}
              onBack={view.unsaved && !view.temporary ? undefined : back}
              leaveRef={leaveRef}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
