import { useState } from 'react';
import { type Folder } from '@/lib/storage/db';
import { RenameIcon, TrashIcon } from '@/components/ui/icons';
import { Modal } from '@/components/ui/Modal';
import { Row } from '@/components/ui/Row';
import { NameForm } from './NameForm';

export function FolderMenu({
  folder,
  onClose,
  onRename,
  onDelete,
}: {
  folder: Folder;
  onClose(): void;
  onRename(name: string): void;
  onDelete(): void;
}) {
  const [renaming, setRenaming] = useState(false);

  if (renaming) {
    return (
      <Modal title="Rename folder" onClose={onClose}>
        <NameForm label="Folder name" initial={folder.name} submit="Save" onSubmit={onRename} />
      </Modal>
    );
  }

  return (
    <Modal title={folder.name} subtitle="Folder" onClose={onClose}>
      <div className="rows">
        <Row icon={<RenameIcon />} label="Rename" onPress={() => setRenaming(true)} />
        <Row icon={<TrashIcon />} label="Delete folder" danger onPress={onDelete} />
      </div>
      <p className="sheet__note">Deleting a folder keeps its notes; they move to All notes.</p>
    </Modal>
  );
}
