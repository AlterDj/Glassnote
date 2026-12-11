import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { Engine } from '@/engine/engine';
import type { Paper } from '@/engine/types';
import { useOpenNoteSync } from '@/features/account';
import { clearLive, Guest, Host, liveBoard, stopHosting } from '@/features/live';
import { createAutosave, type Unsaved } from '@/lib/storage/autosave';
import { backupBlob } from '@/lib/storage/backup';
import { DEFAULT_TITLE, deleteNote, getAsset, type LoadedNote, type NoteMeta } from '@/lib/storage/db';
import { writeThumb } from '@/lib/thumbs';

export interface NoteEngineOptions {
  /** A live board joined to look at or work on now, never kept on this device. */
  temporary: boolean;
  /** The editor puts its "save everything before leaving" routine here. */
  leaveRef?: RefObject<(() => Promise<void>) | null>;
}

/**
 * The engine for an open note: made on the canvas host, loaded, saved as writing pauses
 * (and the moment the page is hidden), tidied up on leaving, and following a live board
 * while one is open here. Also the note's title and paper, which the engine shares.
 */
export function useNoteEngine(note: LoadedNote, { temporary, leaveRef }: NoteEngineOptions) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [paper, setPaper] = useState<Paper>(note.meta.paper);
  const [title, setTitle] = useState(note.meta.title);
  const autosaveRef = useRef<ReturnType<typeof createAutosave> | null>(null);

  useEffect(() => {
    const eng = new Engine(hostRef.current!);
    // For measuring and debugging in development only; never in a build.
    if (import.meta.env.DEV) (window as unknown as { __engine?: Engine }).__engine = eng;
    eng.setAssetLoader(getAsset);
    eng.load(note.elements, note.meta.camera, note.meta.paper);
    setPaper(note.meta.paper);

    setTitle(note.meta.title);

    // Saved once writing pauses, never while the pen or a finger is down.
    const saving = createAutosave(
      note.meta,
      () => eng.snapshot(),
      1200,
      () => eng.isBusy(),
    );
    // A live board that is not kept here is never written to this device.
    const autosave = temporary ? { ...saving, schedule() {}, update() {}, flush: async () => {} } : saving;
    autosaveRef.current = autosave;
    // The library picture only needs redrawing if the drawing or the paper changed.
    let thumbStale = false;
    const offPersist = eng.onPersist((kind) => {
      if (kind !== 'camera') thumbStale = true;
      autosave.schedule(kind);
    });

    const leave = async () => {
      if (temporary) return;
      try {
        eng.settle();
        const snap = eng.snapshot();
        await autosave.flush();
        const meta = autosave.meta();
        // A note that was opened and left blank is not worth keeping.
        if (snap.elements.length === 0 && meta.title === DEFAULT_TITLE) {
          await deleteNote(meta.id);
        } else if (thumbStale) {
          thumbStale = false;
          await writeThumb(meta.id, snap.elements, snap.paper, eng.loadedImage);
        }
      } catch (err) {
        console.error('Could not finish saving the note', err);
      }
    };
    if (leaveRef) leaveRef.current = leave;
    // Android can kill a backgrounded tab without warning, so save the moment we are hidden.
    const onHide = () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    };
    const onPageHide = () => void autosave.flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);

    setEngine(eng);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      offPersist();
      if (leaveRef?.current === leave) leaveRef.current = null;
      autosaveRef.current = null;
      eng.destroy();
      void autosave.flush();
      setEngine(null);
    };
  }, [note, leaveRef, temporary]);

  // A live board: follow it while it is open here; closing it here leaves (or, for the
  // host, ends) the board.
  useEffect(() => {
    if (!engine) return;
    const id = note.meta.id;
    const board = liveBoard();
    const flush = async () => {
      engine.settle();
      await autosaveRef.current?.flush();
    };
    const off = board instanceof Guest && board.noteId === id ? board.attach(engine, flush) : null;
    return () => {
      off?.();
      const b = liveBoard();
      if (b instanceof Host && b.noteId === id) stopHosting();
      clearLive();
    };
  }, [engine, note.meta.id]);

  // Changes made to this note on another device arrive here, in place.
  const adopt = useCallback((meta: NoteMeta, unsaved: Unsaved) => {
    setTitle(autosaveRef.current?.adopt(meta, unsaved) ?? meta.title);
  }, []);
  const unsavedNow = useCallback(() => autosaveRef.current?.unsaved() ?? { doc: false, meta: false }, []);
  const paperNow = useCallback(() => autosaveRef.current?.meta().paper ?? note.meta.paper, [note]);
  useOpenNoteSync(engine, note.meta.id, { adopt, paperNow, unsavedNow }, temporary);

  const rename = useCallback((next: string) => {
    const clean = next.trim() || DEFAULT_TITLE;
    setTitle(clean);
    autosaveRef.current?.update({ title: clean });
  }, []);
  useEffect(() => engine?.setNoteTitle(title), [engine, title]);

  /** The note as an importable file, with everything written so far. */
  const noteFile = useCallback(async () => {
    engine?.settle();
    await autosaveRef.current?.flush();
    return backupBlob([note.meta.id]);
  }, [engine, note]);

  const changePaper = useCallback(
    (next: Paper) => {
      setPaper(next);
      engine?.setPaper(next);
    },
    [engine],
  );

  /** Save what is written, then give the note's id: to hand it to another device. */
  const saveForHandoff = async () => {
    engine?.settle();
    await autosaveRef.current?.flush();
    return note.meta.id;
  };

  return { hostRef, engine, paper, title, rename, noteFile, changePaper, saveForHandoff };
}
