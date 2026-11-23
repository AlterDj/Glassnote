import { layoutPages } from '@/engine/pages';
import { fileName, saveFile } from '@/features/export';
import { describePdf, importPdf, PAGE_WIDTH } from '@/features/import';
import { BACKUP_EXTENSION, backupBlob, describeImport, importNoteFile } from '@/lib/storage/backup';
import { createNote, DEFAULT_TITLE, saveNote } from '@/lib/storage/db';

interface LibraryFilesOptions {
  /** New notes from a PDF go in this folder. */
  folderId: string | null;
  say(text: string): void;
  onOpen(id: string): void;
  /** Notes arrived: read the library again, pictures and all. */
  onImported(): Promise<void>;
}

/** Backing up every note, and bringing files in: a backup, a note file or a PDF. */
export function useLibraryFiles({ folderId, say, onOpen, onImported }: LibraryFilesOptions) {
  const backUp = async (total: number) => {
    try {
      const stamp = new Date().toISOString().slice(0, 10);
      const how = await saveFile(fileName(`Glassnote backup ${stamp}`, BACKUP_EXTENSION), await backupBlob());
      if (how !== 'cancelled') say(total === 1 ? 'Backed up 1 note' : `Backed up ${total} notes`);
    } catch (err) {
      console.error('Backup failed', err);
      say('The backup could not be saved');
    }
  };

  /** A PDF becomes a new note with its pages laid out, ready to write on. */
  const importPdfFile = async (file: File) => {
    try {
      say('Opening the PDF…');
      const result = await importPdf(file, (done, n) => say(`Reading page ${Math.min(done + 1, n)} of ${n}`));
      const title = file.name.replace(/\.pdf$/i, '').trim() || DEFAULT_TITLE;
      const note = await createNote(title, folderId);
      const margin = 16;
      const zoom = Math.min(1.5, (window.innerWidth - margin * 2) / PAGE_WIDTH);
      await saveNote(
        { ...note.meta, camera: { x: -margin / zoom, y: -margin / zoom, zoom } },
        layoutPages(result.pages, PAGE_WIDTH / 2, 0),
      );
      say(describePdf(result));
      onOpen(note.meta.id);
    } catch (err) {
      console.error('Could not read the PDF', err);
      say('That PDF could not be read');
    }
  };

  const importFile = async (file: File) => {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return importPdfFile(file);
    try {
      const result = await importNoteFile(file);
      await onImported();
      say(describeImport(result));
    } catch (err) {
      console.error('Import failed', err);
      say(err instanceof Error ? err.message : 'That file could not be imported');
    }
  };

  return { backUp, importFile };
}
