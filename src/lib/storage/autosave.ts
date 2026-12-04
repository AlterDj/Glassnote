import type { Paper, SceneElement } from '@/engine/types';
import type { Camera } from '@/engine/viewport';
import { saveNote, type NoteMeta } from './db';

type Snapshot = () => { elements: SceneElement[]; camera: Camera; paper: Paper };

/**
 * Debounced saving for one open note. Ink changes rewrite the note's elements;
 * camera and paper changes rewrite just the small metadata record.
 */
/**
 * Saves the note a moment after it changes. `busy` says the pen or a finger is down: then
 * the save waits, so writing is never interrupted by one.
 */
export function createAutosave(meta: NoteMeta, snapshot: Snapshot, delayMs = 500, busy: () => boolean = () => false) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let docDirty = false;
  let metaDirty = false;
  let current = meta;

  async function write(): Promise<void> {
    if (!docDirty && !metaDirty) return;
    const snap = snapshot();
    const withDoc = docDirty;
    current = {
      ...current,
      camera: snap.camera,
      paper: snap.paper,
      updatedAt: withDoc ? Date.now() : current.updatedAt,
    };
    docDirty = false;
    metaDirty = false;
    try {
      await saveNote(current, withDoc ? snap.elements : undefined);
    } catch (err) {
      // Keep the flags set so the next change retries.
      docDirty ||= withDoc;
      metaDirty = true;
      console.error('Autosave failed', err);
    }
  }

  /** When the delay is up: wait while a touch is down, then save when the browser is idle. */
  function later(): void {
    if (busy()) {
      timer = setTimeout(later, 300);
      return;
    }
    const idle = (globalThis as { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number })
      .requestIdleCallback;
    if (idle) idle(() => void write(), { timeout: 1000 });
    else void write();
  }

  return {
    schedule(kind: 'doc' | 'camera' | 'meta'): void {
      if (kind === 'doc') docDirty = true;
      else metaDirty = true;
      clearTimeout(timer);
      timer = setTimeout(later, delayMs);
    },
    /** Change details the editor owns besides the drawing, such as the title. */
    update(patch: Partial<Pick<NoteMeta, 'title'>>): void {
      current = { ...current, ...patch };
      metaDirty = true;
      clearTimeout(timer);
      timer = setTimeout(later, delayMs);
    },
    /**
     * Take on the note as it arrived from another device, already saved: it counts as
     * saved here, so it isn't written (and sent back) again. Where it is looked at stays.
     */
    adopt(meta: NoteMeta): void {
      clearTimeout(timer);
      current = { ...meta, camera: current.camera };
      docDirty = false;
      metaDirty = false;
    },
    /** The note's details as last known here. */
    meta: (): NoteMeta => current,
    /** Save now; used when the app is hidden or the note is closed. */
    flush(): Promise<void> {
      clearTimeout(timer);
      return write();
    },
  };
}
