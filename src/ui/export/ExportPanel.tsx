import { useMemo, useState } from 'react';
import type { Paper, SceneElement } from '../../engine/types';
import { exportNote, fileName, FORMATS, type ExportFormat } from '../../export';
import { canShareFiles, saveFile, shareFile, type Handed } from '../../export/save';
import { BACKUP_EXTENSION } from '../../store/backup';
import { getAsset } from '../../store/db';
import { Segmented } from '../controls/controls';
import { SaveIcon, ShareIcon } from '../icons';
import { loadPictures } from '../pictures';

export interface ExportContent {
  elements: readonly SceneElement[];
  paper: Paper;
  /** Pictures that are already decoded, so they need not be read from storage again. */
  ready?: (assetId: string) => CanvasImageSource | null;
}

const ABOUT: Record<ExportFormat, string> = {
  png: 'A picture. Ink only leaves the background see-through.',
  pdf: 'One page, sized to fit everything on the note.',
  svg: 'A drawing that stays sharp at any size.',
};

const sharing = canShareFiles();

/** Choose a format and send the note, or the selected part of it, out of the app. */
export function ExportPanel({
  title,
  load,
  selected,
  pagesSetup,
  noteFile,
}: {
  title: string;
  /** The note as it is right now. */
  load(): Promise<ExportContent | null> | ExportContent | null;
  /** The selected elements, when there is a selection to export on its own. */
  selected?: () => SceneElement[];
  /** On a pages note: how many pages and of what size. */
  pagesSetup?: () => { count: number; size: string } | null;
  /** The note as a file that can be imported again; absent when it cannot be made. */
  noteFile?: () => Promise<Blob>;
}) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scope, setScope] = useState<'all' | 'selection'>(selected ? 'selection' : 'all');
  const [paper, setPaper] = useState<'paper' | 'ink'>('paper');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  // A pages note: how many pages, and their size, for the PDF note.
  const pagesNote = useMemo(() => {
    const setup = pagesSetup?.();
    if (!setup) return null;
    return `${setup.count} ${setup.count === 1 ? 'page' : 'pages'}, ${setup.size}`;
  }, [pagesSetup]);

  const report = (how: Handed) =>
    setStatus(how === 'saved' ? 'Saved.' : how === 'shared' ? 'Shared.' : '');

  const run = async (hand: (name: string, blob: Blob) => Promise<Handed>) => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      const content = await load();
      const elements = scope === 'selection' && selected ? selected() : content?.elements;
      if (!content || !elements || elements.length === 0) {
        setStatus('There is nothing here to export yet.');
        return;
      }
      const pictures = await loadPictures(elements, content.ready);
      let blob: Blob | null;
      try {
        blob = await exportNote(format, {
          elements,
          paper: content.paper,
          withPaper: paper === 'paper',
          image: pictures.image,
          assetBlob: getAsset,
          wholeNote: !(scope === 'selection' && selected),
        });
      } finally {
        pictures.close();
      }
      if (!blob) {
        setStatus('There is nothing here to export yet.');
        return;
      }
      report(await hand(fileName(title, format), blob));
    } catch (err) {
      console.error('Export failed', err);
      setStatus('That did not work. Try a different format.');
    } finally {
      setBusy(false);
    }
  };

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

  return (
    <div className="export">
      <Segmented<ExportFormat> label="Format" value={format} options={FORMATS} onChange={setFormat} />
      {selected && (
        <Segmented<'all' | 'selection'>
          label="What to export"
          value={scope}
          options={[
            { value: 'selection', label: 'Selection' },
            { value: 'all', label: 'Whole note' },
          ]}
          onChange={setScope}
        />
      )}
      <Segmented<'paper' | 'ink'>
        label="Background"
        value={paper}
        options={[
          { value: 'paper', label: 'With paper' },
          { value: 'ink', label: 'Ink only' },
        ]}
        onChange={setPaper}
      />
      <p className="sheet__note">
        {pagesNote && format === 'pdf'
          ? `${pagesNote}, one PDF page each at true size${paper === 'ink' ? ', on plain white' : ''}.`
          : format === 'pdf' && paper === 'ink'
            ? 'One page, on plain white.'
            : ABOUT[format]}
      </p>

      <div className="export__actions">
        {sharing && (
          <button
            type="button"
            className="solid-button"
            disabled={busy}
            onClick={() => void run(shareFile)}
          >
            <ShareIcon />
            Share
          </button>
        )}
        <button
          type="button"
          className={sharing ? 'soft-button' : 'solid-button'}
          disabled={busy}
          onClick={() => void run(saveFile)}
        >
          <SaveIcon />
          Save
        </button>
      </div>

      {noteFile && (
        <button
          type="button"
          className="soft-button soft-button--wide"
          disabled={busy}
          onClick={() => void saveNoteFile()}
        >
          Save as a note file
        </button>
      )}
      <p className="sheet__note" role="status">
        {busy
          ? 'Working…'
          : status ||
            (noteFile ? 'A note file stays editable: import it from the library menu.' : '')}
      </p>
    </div>
  );
}
