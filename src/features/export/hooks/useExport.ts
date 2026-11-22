import { useState } from 'react';
import type { Paper, SceneElement } from '@/engine/types';
import { BACKUP_EXTENSION } from '@/lib/storage/backup';
import { getAsset } from '@/lib/storage/db';
import { exportNote, fileName, type ExportFormat } from '../exportNote';
import { loadPictures } from '../pictures';
import { saveFile, type Handed } from '../save';

export interface ExportContent {
  elements: readonly SceneElement[];
  paper: Paper;
  /** Pictures that are already decoded, so they need not be read from storage again. */
  ready?: (assetId: string) => CanvasImageSource | null;
}

export interface ExportSource {
  title: string;
  /** The note as it is right now. */
  load(): Promise<ExportContent | null> | ExportContent | null;
  /** The selected elements, when there is a selection to export on its own. */
  selected?: () => SceneElement[];
  /** The note as a file that can be imported again; absent when it cannot be made. */
  noteFile?: () => Promise<Blob>;
}

export interface ExportChoice {
  format: ExportFormat;
  scope: 'all' | 'selection';
  paper: 'paper' | 'ink';
}

/**
 * Making the file and handing it on (saved or shared), one job at a time, with a line
 * saying how it went.
 */
export function useExport({ title, load, selected, noteFile }: ExportSource, choice: ExportChoice) {
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');

  const report = (how: Handed) => setStatus(how === 'saved' ? 'Saved.' : how === 'shared' ? 'Shared.' : '');

  /** Export the note (or the selection) in the chosen format and hand it to `hand`. */
  const run = async (hand: (name: string, blob: Blob) => Promise<Handed>) => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      const content = await load();
      const elements = choice.scope === 'selection' && selected ? selected() : content?.elements;
      if (!content || !elements || elements.length === 0) {
        setStatus('There is nothing here to export yet.');
        return;
      }
      const pictures = await loadPictures(elements, content.ready);
      let blob: Blob | null;
      try {
        blob = await exportNote(choice.format, {
          elements,
          paper: content.paper,
          withPaper: choice.paper === 'paper',
          image: pictures.image,
          assetBlob: getAsset,
          wholeNote: !(choice.scope === 'selection' && selected),
        });
      } finally {
        pictures.close();
      }
      if (!blob) {
        setStatus('There is nothing here to export yet.');
        return;
      }
      report(await hand(fileName(title, choice.format), blob));
    } catch (err) {
      console.error('Export failed', err);
      setStatus('That did not work. Try a different format.');
    } finally {
      setBusy(false);
    }
  };

  /** Save the note as a file that can be imported again. */
  const saveNoteFile = async () => {
    if (busy || !noteFile) return;
    setBusy(true);
    setStatus('');
    try {
      report(await saveFile(fileName(title, BACKUP_EXTENSION), await noteFile()));
    } catch (err) {
      console.error('Could not save the note file', err);
      setStatus('The note file could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return { busy, status, run, saveNoteFile };
}
