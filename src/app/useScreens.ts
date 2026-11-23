import { useCallback, useEffect, useRef, useState } from 'react';
import type { OpenedLink } from '@/features/handoff';
import { blankNote, loadNote, requestPersistence, startUp, type LoadedNote } from '@/lib/storage/db';
import { remember, remembered, takeHandoffLink } from './navigation';
import { clipFrom } from './screenClip';

export type View =
  | { kind: 'loading' }
  | { kind: 'library' }
  | { kind: 'editor'; note: LoadedNote; unsaved: boolean; temporary?: boolean };

/**
 * Which screen is showing (the library or a note) and how the app moves between them:
 * starting up where it left off, the browser's history and back gesture, and handoff
 * links that open the app.
 */
export function useScreens() {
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

  /** A live board joined: shown at once, never kept here. */
  const openLive = (note: LoadedNote) => {
    setOrigin(clipFrom(undefined));
    show(note, true, true);
  };

  return { view, link, setLink, origin, leaveRef, back, open, openLive };
}
