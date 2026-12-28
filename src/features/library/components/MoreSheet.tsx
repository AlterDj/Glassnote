import { Modal, Row } from '@/components/ui';
import {
  FolderIcon,
  HandoffIcon,
  ImportIcon,
  ReceiveIcon,
  SaveIcon,
  SettingsIcon,
  SparkleIcon,
  TutorialIcon,
} from '@/components/ui/icons';
import type { Folder } from '@/lib/storage/db';
import type { LibraryMenu } from '../menu';

interface MoreSheetProps {
  /** The folder being shown, whose own menu can be opened from here. */
  folder: Folder | null;
  onMenu(menu: LibraryMenu): void;
  onBackUp(): void;
  onImport(): void;
}

/** The library's ⋯ sheet: the tutorial, what's new, handoff, backup, import, settings, the folder. */
export function MoreSheet({ folder, onMenu, onBackUp, onImport }: MoreSheetProps) {
  return (
    <Modal title="Library" onClose={() => onMenu(null)}>
      <div className="rows">
        <Row icon={<TutorialIcon />} label="Tutorial: what you can do" onPress={() => onMenu({ kind: 'tutorial' })} />
        <Row icon={<SparkleIcon />} label="What’s new" onPress={() => onMenu({ kind: 'whats-new' })} />
        <Row
          icon={<HandoffIcon />}
          label="Hand off notes to another device"
          onPress={() => onMenu({ kind: 'handoff', ids: null })}
        />
        <Row
          icon={<ReceiveIcon />}
          label="Receive notes from another device"
          onPress={() => onMenu({ kind: 'receive' })}
        />
        <Row icon={<SaveIcon />} label="Back up all notes" onPress={onBackUp} />
        <Row icon={<ImportIcon />} label="Import notes, a backup or a PDF" onPress={onImport} />
        <Row icon={<SettingsIcon />} label="Settings" onPress={() => onMenu({ kind: 'settings' })} />
        {folder && (
          <Row
            icon={<FolderIcon />}
            label={`Folder “${folder.name}”`}
            onPress={() => onMenu({ kind: 'folder', id: folder.id })}
          />
        )}
      </div>
      <p className="sheet__note">
        A PDF opens as a new note to write on. A backup is one file holding every note, folder and picture. Importing
        never removes anything: it adds notes and replaces only older copies of the same note.
      </p>
    </Modal>
  );
}
