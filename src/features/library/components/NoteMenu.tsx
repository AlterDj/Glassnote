import { activePages } from '@/engine/pageSetup';
import { useState } from 'react';
import { loadNote, type Folder, type NoteMeta } from '@/lib/storage/db';
import { backupBlob } from '@/lib/storage/backup';
import { formatWhen } from '../arrange';
import { ExportPanel } from '@/features/export';
import {
  CheckIcon,
  CanvasIcon,
  DuplicateIcon,
  PagesIcon,
  FolderIcon,
  PinIcon,
  PlusIcon,
  RenameIcon,
  ShareIcon,
  TrashIcon,
} from '@/components/ui/icons';
import { HandoffIcon } from '@/components/ui/icons';
import { Modal } from '@/components/ui/Modal';
import { Row } from '@/components/ui/Row';
import { NameForm } from './NameForm';

export function NoteMenu({
  note,
  folders,
  onClose,
  onRename,
  onPin,
  onDuplicate,
  onCopyAs,
  onHandoff,
  onMove,
  onNewFolder,
  onDelete,
}: {
  note: NoteMeta;
  folders: Folder[];
  onClose(): void;
  onRename(title: string): void;
  onPin(): void;
  onDuplicate(): void;
  /** A copy as the other kind of note: pages from a canvas, or a canvas from pages. */
  onCopyAs(kind: 'pages' | 'canvas'): void;
  /** Hand this note to another device. */
  onHandoff(): void;
  onMove(folderId: string | null): void;
  onNewFolder(): void;
  onDelete(): void;
}) {
  const [mode, setMode] = useState<'actions' | 'rename' | 'move' | 'export'>('actions');

  if (mode === 'export') {
    return (
      <Modal title="Share or export" subtitle={note.title} onClose={onClose}>
        <ExportPanel
          title={note.title}
          load={async () => {
            const loaded = await loadNote(note.id);
            return loaded && { elements: loaded.elements, paper: loaded.meta.paper };
          }}
          noteFile={() => backupBlob([note.id])}
        />
      </Modal>
    );
  }

  if (mode === 'rename') {
    return (
      <Modal title="Rename note" onClose={onClose}>
        <NameForm label="Title" initial={note.title} submit="Save" onSubmit={onRename} />
      </Modal>
    );
  }

  if (mode === 'move') {
    return (
      <Modal title="Move to" subtitle={note.title} onClose={onClose}>
        <div className="rows" role="radiogroup" aria-label="Folder">
          {[{ id: null as string | null, name: 'No folder' }, ...folders].map((f) => (
            <button
              key={f.id ?? 'none'}
              type="button"
              role="radio"
              className="row"
              aria-checked={note.folderId === f.id}
              onClick={() => onMove(f.id)}
            >
              <FolderIcon />
              <span className="row__label">{f.name}</span>
              {note.folderId === f.id && <CheckIcon />}
            </button>
          ))}
          <Row icon={<PlusIcon />} label="New folder" onPress={onNewFolder} />
        </div>
      </Modal>
    );
  }

  return (
    <Modal title={note.title} subtitle={`Edited ${formatWhen(note.updatedAt)}`} onClose={onClose}>
      <div className="rows">
        <Row icon={<RenameIcon />} label="Rename" onPress={() => setMode('rename')} />
        <Row icon={<PinIcon />} label={note.pinned ? 'Unpin' : 'Pin to top'} onPress={onPin} />
        <Row icon={<DuplicateIcon />} label="Duplicate" onPress={onDuplicate} />
        {activePages(note.paper) ? (
          <Row icon={<CanvasIcon />} label="Copy as canvas" onPress={() => onCopyAs('canvas')} />
        ) : (
          <Row icon={<PagesIcon />} label="Copy as pages" onPress={() => onCopyAs('pages')} />
        )}
        <Row icon={<FolderIcon />} label="Move to folder" onPress={() => setMode('move')} />
        <Row icon={<HandoffIcon />} label="Hand off to another device" onPress={onHandoff} />
        <Row icon={<ShareIcon />} label="Share or export" onPress={() => setMode('export')} />
        <Row icon={<TrashIcon />} label="Delete" danger onPress={onDelete} />
      </div>
    </Modal>
  );
}
