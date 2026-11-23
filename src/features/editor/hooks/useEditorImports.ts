import type { Engine } from '@/engine/engine';
import { describePdf, importPdf, parseTableFile, type ImportedTable } from '@/features/import';
import { describeImport, importNoteFile } from '@/lib/storage/backup';
import type { Status } from './useStatus';

/**
 * Files brought into the open note: PDF pages onto it, a table onto it, or a note or
 * backup file into the library (this note stays open).
 */
export function useEditorImports(engine: Engine, status: Status, placeTable: (table: ImportedTable | null) => void) {
  const addPdf = async (file: File) => {
    status.stop();
    status.show('Opening the PDF…');
    let text: string;
    try {
      const result = await importPdf(file, (done, total) =>
        status.show(`Reading page ${Math.min(done + 1, total)} of ${total}`),
      );
      engine.insertPages(result.pages);
      text = describePdf(result);
    } catch (err) {
      console.error('Could not read the PDF', err);
      text = 'That PDF could not be read';
    }
    status.say(text);
  };

  const addTableFile = async (file: File) => {
    try {
      placeTable(await parseTableFile(file));
    } catch (err) {
      console.error('Could not read the table', err);
      status.say(err instanceof Error ? err.message : 'That table could not be read');
    }
  };

  /** A note or backup file joins the library, as it would from there; this note stays open. */
  const addNoteFile = async (file: File) => {
    status.stop();
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return addPdf(file);
    let text: string;
    try {
      text = `Library: ${describeImport(await importNoteFile(file))}`;
    } catch (err) {
      console.error('Import failed', err);
      text = err instanceof Error ? err.message : 'That file could not be imported';
    }
    status.say(text);
  };

  return { addPdf, addTableFile, addNoteFile };
}
