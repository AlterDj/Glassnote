import { AccountSheet, useArriving } from '@/features/account';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '@/components/ui';
import { SPRING } from '@/components/ui/motion';
import { PlusIcon } from '@/components/ui/icons';
import { HandoffPanel, type OpenedLink, ReceivePanel } from '@/features/handoff';
import { HandwritingSetup } from '@/features/handwriting';
import { clearFarewell, JoinPanel, useLive } from '@/features/live';
import { SettingsPanel, useSettings } from '@/features/settings';
import { Tutorial } from '@/features/tutorial';
import { WhatsNew, WhatsNewButton } from '@/features/whatsNew';
import {
  copyNoteAs,
  createFolder,
  createNote,
  DEFAULT_TITLE,
  deleteFolder,
  duplicateNote,
  renameFolder,
  updateNote,
  type LoadedNote,
} from '@/lib/storage/db';
import { DESK_DARK, DESK_LIGHT, setStatusBar, useSystemDark } from '@/lib/statusBar';
import { arrangeNotes } from '../arrange';
import { useLibraryFiles } from '../hooks/useLibraryFiles';
import { useLibraryNotes } from '../hooks/useLibraryNotes';
import { useMessage } from '../hooks/useMessage';
import { useUndoDelete } from '../hooks/useUndoDelete';
import type { LibraryMenu } from '../menu';
import { useLibraryPrefs } from '../prefs';
import { FolderMenu } from './FolderMenu';
import { LibraryHeader } from './LibraryHeader';
import { LibraryToasts } from './LibraryToasts';
import { MoreSheet } from './MoreSheet';
import { NameForm } from './NameForm';
import { newPageOptions, NewNotePanel } from './NewNotePanel';
import { NoteGrid } from './NoteGrid';
import { NoteMenu } from './NoteMenu';
import { SortSheet } from './SortSheet';

interface LibraryProps {
  /** Open a note; `from` is where its card sits on screen, for the opening animation. */
  onOpen(id: string, from?: DOMRect): void;
  /** Open a live board that is not kept on this device. */
  onOpenLive?(note: LoadedNote): void;
  /** A handoff link the app was opened with: receive at once, or pick notes to send. */
  link?: OpenedLink | null;
  /** The link has been taken up. */
  onLink?(): void;
}

/** The library: every note as a card, folders, search, and the sheets that act on them. */
export function Library({ onOpen, link, onLink, onOpenLive }: LibraryProps) {
  const dark = useSystemDark();
  useEffect(() => setStatusBar(dark ? DESK_DARK : DESK_LIGHT), [dark]);
  const prefs = useLibraryPrefs();
  const { notes, folders, thumbs, changed, refresh, refreshPictures } = useLibraryNotes();
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<LibraryMenu>(null);
  const { message, say } = useMessage();
  const trash = useUndoDelete(refresh);
  const fileRef = useRef<HTMLInputElement>(null);

  // A remembered folder may have been deleted since.
  const folder = folders.find((f) => f.id === prefs.folderId) ?? null;
  const folderId = folder?.id ?? null;
  const files = useLibraryFiles({ folderId, say, onOpen: (id) => onOpen(id), onImported: refreshPictures });

  // Opened by a handoff link: receive straight away, or pick the notes to send.
  useEffect(() => {
    if (!link) return;
    setMenu(
      link.kind === 'send'
        ? { kind: 'handoff', ids: null, to: link.code }
        : link.kind === 'join'
          ? { kind: 'join', code: link.code }
          : { kind: 'receive', code: link.code },
    );
    onLink?.();
  }, [link]); // eslint-disable-line react-hooks/exhaustive-deps

  // Taken out of a live board that ended: say why, once.
  const farewell = useLive((s) => s.farewell);
  useEffect(() => {
    if (!farewell) return;
    say(farewell);
    clearFarewell();
  }, [farewell]); // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(
    () => (notes ? arrangeNotes(notes, { folderId, search, sort: prefs.sort }) : []),
    [notes, folderId, search, prefs.sort],
  );

  /** A note is a canvas or pages for good, so New note asks which (unless Settings says). */
  const newNote = async (from: DOMRect) => {
    const s = useSettings.getState();
    if (s.newNotes === 'ask') return setMenu({ kind: 'new-note', from });
    await createAs(s.newNotes, from);
  };

  const createAs = async (kind: 'canvas' | 'pages', from?: DOMRect) => {
    const note = await createNote(DEFAULT_TITLE, folderId, kind === 'pages' ? newPageOptions() : undefined);
    setMenu(null);
    onOpen(note.meta.id, from);
  };

  const act = async (work: Promise<unknown>, close = true) => {
    if (close) setMenu(null);
    await work;
    await refresh();
  };

  const arriving = useArriving();
  const total = notes?.length ?? 0;
  const menuNote = menu?.kind === 'note' ? notes?.find((n) => n.id === menu.id) : undefined;
  const menuFolder = menu?.kind === 'folder' ? folders.find((f) => f.id === menu.id) : undefined;
  const close = () => setMenu(null);

  return (
    <div className={dark ? 'library surface-dark' : 'library'}>
      <div className="library__scroll">
        <LibraryHeader
          folder={folder}
          folders={folders}
          count={notes === null ? null : shown.length}
          search={search}
          onSearch={setSearch}
          menu={menu}
          onMenu={setMenu}
          onFolder={prefs.setFolder}
        />
        <NoteGrid
          shown={notes === null ? null : shown}
          thumbs={thumbs}
          changed={changed}
          search={search}
          total={total}
          arriving={arriving}
          onOpen={(id, rect) => onOpen(id, rect)}
          onMenu={(id) => setMenu({ kind: 'note', id })}
        />
      </div>

      <motion.button
        type="button"
        className="fab"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        whileTap={{ scale: 0.95 }}
        transition={SPRING}
        onClick={(e) => void newNote(e.currentTarget.getBoundingClientRect())}
      >
        <PlusIcon />
        New note
      </motion.button>

      <WhatsNewButton className="whats-new-fab" onOpen={() => setMenu({ kind: 'whats-new' })} />

      <LibraryToasts deleted={trash.deleted} message={message} onUndo={() => void trash.undo()} />

      <input
        ref={fileRef}
        type="file"
        accept=".json,.pdf,application/json,application/pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void files.importFile(file);
        }}
      />

      <AnimatePresence>
        {menu?.kind === 'more' && (
          <MoreSheet
            key="more"
            folder={folder}
            onMenu={setMenu}
            onBackUp={() => {
              setMenu(null);
              void files.backUp(total);
            }}
            onImport={() => {
              setMenu(null);
              fileRef.current?.click();
            }}
          />
        )}
        {menu?.kind === 'account' && (
          <Modal key="account" title="Account" onClose={close}>
            <AccountSheet />
          </Modal>
        )}
        {menu?.kind === 'settings' && (
          <Modal key="settings" title="Settings" onClose={close}>
            <SettingsPanel
              onHandwriting={() => setMenu({ kind: 'handwriting' })}
              onTutorial={() => setMenu({ kind: 'tutorial' })}
            />
          </Modal>
        )}
        {menu?.kind === 'tutorial' && (
          <Tutorial
            key="tutorial"
            onClose={() => {
              useSettings.getState().set({ tutorialSeen: true });
              setMenu(null);
            }}
          />
        )}
        {menu?.kind === 'whats-new' && <WhatsNew key="whats-new" onClose={close} />}
        {menu?.kind === 'handwriting' && (
          <HandwritingSetup key="handwriting" onClose={() => setMenu({ kind: 'settings' })} />
        )}
        {menu?.kind === 'handoff' && (
          <Modal
            key={`handoff-${menu.to ?? ''}`}
            title={menu.to ? 'Send to your other device' : 'Hand off to another device'}
            onClose={close}
          >
            <HandoffPanel
              noteIds={menu.ids}
              to={menu.to}
              notes={(notes ?? []).filter((n) => !n.deletedAt)}
              onClose={close}
            />
          </Modal>
        )}
        {menu?.kind === 'join' && (
          <Modal key={`join-${menu.code}`} title="Join a live board" onClose={close}>
            <JoinPanel
              code={menu.code}
              onOpen={(id) => onOpen(id)}
              onOpenLive={(note) => onOpenLive?.(note)}
              onClose={close}
            />
          </Modal>
        )}
        {menu?.kind === 'receive' && (
          <Modal key={`receive-${menu.code ?? ''}`} title="Receive from another device" onClose={close}>
            <ReceivePanel
              initialCode={menu.code}
              onReceived={() => void refreshPictures()}
              onSendTo={(code) => setMenu({ kind: 'handoff', ids: null, to: code })}
              onJoin={(code) => setMenu({ kind: 'join', code })}
              onClose={close}
            />
          </Modal>
        )}
        {menu?.kind === 'new-note' && (
          <Modal key="new-note" title="New note" onClose={close}>
            <NewNotePanel onCreate={(kind) => void createAs(kind, menu.from)} />
          </Modal>
        )}
        {menuNote && (
          <NoteMenu
            key="note"
            note={menuNote}
            folders={folders}
            onClose={close}
            onRename={(title) => act(updateNote(menuNote.id, { title }))}
            onPin={() => act(updateNote(menuNote.id, { pinned: !menuNote.pinned }))}
            onDuplicate={() => act(duplicateNote(menuNote.id))}
            onHandoff={() => setMenu({ kind: 'handoff', ids: [menuNote.id] })}
            onCopyAs={(kind) => act(copyNoteAs(menuNote.id, kind, newPageOptions()))}
            onMove={(to) => act(updateNote(menuNote.id, { folderId: to }))}
            onNewFolder={() => setMenu({ kind: 'new-folder', moveNoteId: menuNote.id })}
            onDelete={() => {
              setMenu(null);
              void trash.remove(menuNote);
            }}
          />
        )}
        {menuFolder && (
          <FolderMenu
            key="folder"
            folder={menuFolder}
            onClose={close}
            onRename={(name) => act(renameFolder(menuFolder.id, name))}
            onDelete={() => {
              if (prefs.folderId === menuFolder.id) prefs.setFolder(null);
              void act(deleteFolder(menuFolder.id));
            }}
          />
        )}
        {menu?.kind === 'new-folder' && (
          <Modal key="new-folder" title="New folder" onClose={close}>
            <NameForm
              label="Folder name"
              initial=""
              submit="Create"
              onSubmit={(name) =>
                act(
                  createFolder(name).then(async (f) => {
                    if (menu.moveNoteId) await updateNote(menu.moveNoteId, { folderId: f.id });
                    else prefs.setFolder(f.id);
                  }),
                )
              }
            />
          </Modal>
        )}
        {menu?.kind === 'sort' && <SortSheet key="sort" onClose={close} />}
      </AnimatePresence>
    </div>
  );
}
