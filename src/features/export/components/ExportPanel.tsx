import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Segmented } from '@/components/ui/Segmented';
import { SaveIcon, ShareIcon } from '@/components/ui/icons';
import { FORMATS, type ExportFormat } from '../exportNote';
import { useExport, type ExportChoice, type ExportSource } from '../hooks/useExport';
import { canShareFiles, saveFile, shareFile } from '../save';

export type { ExportContent } from '../hooks/useExport';

const ABOUT: Record<ExportFormat, string> = {
  png: 'A picture. Ink only leaves the background see-through.',
  pdf: 'One page, sized to fit everything on the note.',
  svg: 'A drawing that stays sharp at any size.',
};

const sharing = canShareFiles();

interface ExportPanelProps extends ExportSource {
  /** On a pages note: how many pages and of what size. */
  pagesSetup?: () => { count: number; size: string } | null;
}

/** Choose a format and send the note, or the selected part of it, out of the app. */
export function ExportPanel({ pagesSetup, ...source }: ExportPanelProps) {
  const [format, setFormat] = useState<ExportFormat>('png');
  const [scope, setScope] = useState<ExportChoice['scope']>(source.selected ? 'selection' : 'all');
  const [paper, setPaper] = useState<ExportChoice['paper']>('paper');
  const { busy, status, run, saveNoteFile } = useExport(source, { format, scope, paper });
  // A pages note: how many pages, and their size, for the PDF note.
  const pagesNote = useMemo(() => {
    const setup = pagesSetup?.();
    if (!setup) return null;
    return `${setup.count} ${setup.count === 1 ? 'page' : 'pages'}, ${setup.size}`;
  }, [pagesSetup]);

  return (
    <div className="export">
      <Segmented<ExportFormat> label="Format" value={format} options={FORMATS} onChange={setFormat} />
      {source.selected && (
        <Segmented<ExportChoice['scope']>
          label="What to export"
          value={scope}
          options={[
            { value: 'selection', label: 'Selection' },
            { value: 'all', label: 'Whole note' },
          ]}
          onChange={setScope}
        />
      )}
      <Segmented<ExportChoice['paper']>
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
          <Button variant="solid" disabled={busy} onClick={() => void run(shareFile)}>
            <ShareIcon />
            Share
          </Button>
        )}
        <Button variant={sharing ? 'soft' : 'solid'} disabled={busy} onClick={() => void run(saveFile)}>
          <SaveIcon />
          Save
        </Button>
      </div>

      {source.noteFile && (
        <Button className="soft-button--wide" disabled={busy} onClick={() => void saveNoteFile()}>
          Save as a note file
        </Button>
      )}
      <p className="sheet__note" role="status">
        {busy
          ? 'Working…'
          : status || (source.noteFile ? 'A note file stays editable: import it from the library menu.' : '')}
      </p>
    </div>
  );
}
