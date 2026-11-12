import type { Paper, SceneElement } from '../engine/types';
import type { Camera } from '../engine/viewport';
import { saveNote, type NoteMeta } from './db';

type Snapshot = () => { elements: SceneElement[]; camera: Camera; paper: Paper };

/**
 * Debounced saving for one open note. Ink changes rewrite the note's elements;
 * camera and paper changes rewrite just the small metadata record.
 */
export function createAutosave(meta: NoteMeta, snapshot: Snapshot, delayMs = 500) {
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

  return {
    schedule(kind: 'doc' | 'camera' | 'meta'): void {
      if (kind === 'doc') docDirty = true;
      else metaDirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => void write(), delayMs);
    },
    /** Change details the editor owns besides the drawing, such as the title. */
    update(patch: Partial<Pick<NoteMeta, 'title'>>): void {
      current = { ...current, ...patch };
      metaDirty = true;
      clearTimeout(timer);
      timer = setTimeout(() => void write(), delayMs);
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
