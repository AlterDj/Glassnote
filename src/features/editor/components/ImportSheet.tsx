import { Row } from '@/components/ui/Row';
import { Sheet } from '@/components/ui/Sheet';
import { ImageIcon, NoteFileIcon, PasteIcon, PdfIcon, TableIcon } from '@/components/ui/icons';

export interface ImportSheetProps {
  onPicture(): void;
  onPdf(): void;
  onTable(): void;
  onPaste(): void;
  onNoteFile(): void;
}

/** What can be brought into the note, from the main menu's Import. */
export function ImportSheet({ onPicture, onPdf, onTable, onPaste, onNoteFile }: ImportSheetProps) {
  return (
    <Sheet anchor="left" label="Import" className="import-sheet">
      <div className="rows">
        <Row icon={<ImageIcon />} label="Picture" onPress={onPicture} />
        <Row icon={<PdfIcon />} label="PDF pages" onPress={onPdf} />
        <Row icon={<TableIcon />} label="Table: CSV, Excel or Markdown" onPress={onTable} />
        <Row icon={<PasteIcon />} label="Paste text, a table or a picture" onPress={onPaste} />
        <Row icon={<NoteFileIcon />} label="Glassnote note or backup" onPress={onNoteFile} />
      </div>
      <p className="sheet__note">
        Pictures, PDF pages and tables land on this page. Copy a table in Notion, Sheets or Docs and paste it here, or
        press and hold on the page to paste. A note or backup file is added to your library.
      </p>
    </Sheet>
  );
}
