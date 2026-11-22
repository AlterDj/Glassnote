import { PenTest } from '../stylus/PenTest';
import { LIFT_MAX } from '../../engine/input/pen';
import {
  FLOW_OPTIONS,
  ORIENTATION_OPTIONS,
  PAGE_SIZE_OPTIONS,
  STYLE_OPTIONS,
  TEMPLATE_OPTIONS,
} from '../pages/options';
import { activePages, type Orientation, type PageFlow, type PageSize, type PageTemplate } from '../../engine/pageSetup';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import {
  createFolder,
  createNote,
  deleteFolder,
  deleteNote,
  copyNoteAs,
  duplicateNote,
  listFolders,
  listNotes,
  listThumbs,
  loadNote,
  renameFolder,
  restoreNote,
  saveNote,
  trashNote,
  updateNote,
  DEFAULT_TITLE,
  type Folder,
  type NoteMeta,
  type LoadedNote,
} from '../../store/db';
import { BACKUP_EXTENSION, backupBlob, describeImport, importNoteFile } from '../../store/backup';
import { arrangeNotes, formatWhen, SORTS } from '../../store/library';
import { layoutPages } from '../../engine/pages';
import { fileName } from '../../export';
import { saveFile } from '../../export/save';
import { ExportPanel } from '../export/ExportPanel';
import { SPRING } from '../controls/controls';
import {
  CheckIcon,
  CloseIcon,
  CanvasIcon,
  DuplicateIcon,
  PagesIcon,
  FolderIcon,
  ImportIcon,
  LettersIcon,
  MoreIcon,
  PinIcon,
  PlusIcon,
  RenameIcon,
  SaveIcon,
  SearchIcon,
  SettingsIcon,
  ShareIcon,
  SortIcon,
  TrashIcon,
  TutorialIcon,
} from '../icons';
import { useLibraryPrefs } from '../state/library';
import {
  PALM_LEVELS,
  useSettings,
  type PalmLevel,
  NEAT_LEVELS,
  type NeatSetting,
  LETTER_LANGS,
  LETTER_STYLES,
  BARREL_ACTIONS,
  type LetterLangSetting,
  EFFECTS,
  type EffectsSetting,
} from '../state/settings';
import { Segmented, SizeSlider } from '../controls/controls';
import { describePdf, importPdf, PAGE_WIDTH } from '../pdfImport';
import { backfillThumb } from '../thumbs';
import type { BarrelAction } from '../../engine/engine';
import type { LetterStyle } from '../../engine/letters/typeset';
import { HandwritingSetup } from '../handwriting/HandwritingSetup';
import { Tutorial } from '../tutorial/Tutorial';
import { HandoffPanel, ReceivePanel } from '../handoff/Handoff';
import { JoinPanel } from '../live/JoinPanel';
import { clearFarewell, useLive } from '../../live/session';
import type { OpenedLink } from '../../handoff/seal';
import { changeMarks, type ChangeMarks } from '../../handoff/payload';
import { HandoffIcon, ReceiveIcon } from '../icons';
import { lastInput } from '../../engine/input/pen';
import { useHandwriting } from '../state/handwriting';
import { DESK_DARK, DESK_LIGHT, setStatusBar, useSystemDark } from '../statusBar';

/** How long a deleted note can be brought back. */
const UNDO_MS = 6000;

type Menu =
  | { kind: 'note'; id: string }
  | { kind: 'folder'; id: string }
  | { kind: 'new-folder'; moveNoteId?: string }
  | { kind: 'sort' }
  | { kind: 'more' }
  | { kind: 'settings' }
  | { kind: 'handwriting' }
  | { kind: 'tutorial' }
  | { kind: 'new-note'; from: DOMRect }
  /** Handing notes to another device: these, or pick them. */
  | { kind: 'handoff'; ids: string[] | null; to?: string }
  | { kind: 'receive'; code?: string }
  /** Joining a live board with this code. */
  | { kind: 'join'; code: string }
  | null;

export function Library({
  onOpen,
  link,
  onLink,
  onOpenLive,
}: {
  /** Open a note; `from` is where its card sits on screen, for the opening animation. */
  onOpen(id: string, from?: DOMRect): void;
  /** Open a live board that is not kept on this device. */
  onOpenLive?(note: LoadedNote): void;
  /** A handoff link the app was opened with: receive at once, or pick notes to send. */
  link?: OpenedLink | null;
  /** The link has been taken up. */
  onLink?(): void;
}) {
  const dark = useSystemDark();
  const tutorialSeen = useSettings((s) => s.tutorialSeen);
  useEffect(() => setStatusBar(dark ? DESK_DARK : DESK_LIGHT), [dark]);
  const prefs = useLibraryPrefs();
  const [notes, setNotes] = useState<NoteMeta[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  /** Notes changed on another device, with marks not yet looked at. */
  const [changed, setChanged] = useState<Record<string, ChangeMarks>>({});
  const [search, setSearch] = useState('');
  const [menu, setMenu] = useState<Menu>(null);
  const [deleted, setDeleted] = useState<NoteMeta | null>(null);
  const [message, setMessage] = useState('');
  const messageTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const fileRef = useRef<HTMLInputElement>(null);
  const urls = useRef(new Map<string, string>());
  const undoTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const alive = useRef(true);

  /** Show a picture for every listed note that has none on screen yet. */
  const syncThumbs = useCallback(async (list: NoteMeta[]) => {
    const missing = list.filter((n) => !urls.current.has(n.id));
    if (missing.length === 0) return;
    const stored = await listThumbs();
    for (const n of missing) {
      // Notes written before the library existed have no picture stored; draw one now.
      const blob = stored.get(n.id) ?? (await backfillThumb(n.id));
      if (!alive.current) return;
      if (!blob || urls.current.has(n.id)) continue;
      const url = URL.createObjectURL(blob);
      urls.current.set(n.id, url);
      setThumbs((t) => ({ ...t, [n.id]: url }));
    }
  }, []);

  const refresh = useCallback(async () => {
    const [n, f, c] = await Promise.all([listNotes(), listFolders(), changeMarks().catch(() => ({}))]);
    if (!alive.current) return n;
    setNotes(n);
    setFolders(f);
    setChanged(c);
    void syncThumbs(n).catch((err) => console.error('Could not draw the thumbnails', err));
    return n;
  }, [syncThumbs]);

  useEffect(() => {
    alive.current = true;
    void refresh().catch((err) => console.error('Could not read the library', err));
    const held = urls.current;
    return () => {
      alive.current = false;
      clearTimeout(undoTimer.current);
      clearTimeout(messageTimer.current);
      for (const url of held.values()) URL.revokeObjectURL(url);
      held.clear();
    };
  }, [refresh]);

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

  const say = (text: string) => {
    clearTimeout(messageTimer.current);
    setMessage(text);
    messageTimer.current = setTimeout(() => setMessage(''), 4500);
  };

  // Taken out of a live board that ended: say why, once.
  const farewell = useLive((s) => s.farewell);
  useEffect(() => {
    if (!farewell) return;
    say(farewell);
    clearFarewell();
  }, [farewell]); // eslint-disable-line react-hooks/exhaustive-deps

  // A remembered folder may have been deleted since.
  const folder = folders.find((f) => f.id === prefs.folderId) ?? null;
  const folderId = folder?.id ?? null;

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

  const remove = async (note: NoteMeta) => {
    setMenu(null);
    clearTimeout(undoTimer.current);
    // Only the latest deletion can be undone; an earlier one is now final.
    if (deleted) void deleteNote(deleted.id);
    await trashNote(note.id);
    await refresh();
    setDeleted(note);
    undoTimer.current = setTimeout(() => {
      void deleteNote(note.id);
      setDeleted(null);
    }, UNDO_MS);
  };

  const undoDelete = async () => {
    if (!deleted) return;
    clearTimeout(undoTimer.current);
    await restoreNote(deleted.id);
    setDeleted(null);
    await refresh();
  };

  const backUp = async () => {
    setMenu(null);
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
      await refreshPictures();
      say(describeImport(result));
    } catch (err) {
      console.error('Import failed', err);
      say(err instanceof Error ? err.message : 'That file could not be imported');
    }
  };

  /** After notes arrive: updated notes need new pictures, so every thumbnail is fetched again. */
  const refreshPictures = async () => {
    for (const url of urls.current.values()) URL.revokeObjectURL(url);
    urls.current.clear();
    setThumbs({});
    await refresh();
  };

  const act = async (work: Promise<unknown>, close = true) => {
    if (close) setMenu(null);
    await work;
    await refresh();
  };

  const total = notes?.length ?? 0;
  const menuNote = menu?.kind === 'note' ? notes?.find((n) => n.id === menu.id) : undefined;
  const menuFolder = menu?.kind === 'folder' ? folders.find((f) => f.id === menu.id) : undefined;
  const searching = search.trim() !== '';

  return (
    <div className={dark ? 'library surface-dark' : 'library'}>
      <div className="library__scroll">
        <header className="library__head">
          <div className="library__titles">
            <h1>{folder ? folder.name : 'Notes'}</h1>
            <p>{notes === null ? ' ' : shown.length === 1 ? '1 note' : `${shown.length} notes`}</p>
          </div>
          <div className="library__actions glass pill">
            <button
              type="button"
              className="icon-button"
              aria-label="Receive notes from another device"
              aria-expanded={menu?.kind === 'receive'}
              onClick={() => setMenu({ kind: 'receive' })}
            >
              <ReceiveIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Sort notes"
              aria-expanded={menu?.kind === 'sort'}
              onClick={() => setMenu({ kind: 'sort' })}
            >
              <SortIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Backup, import and folder options"
              aria-expanded={menu?.kind === 'more'}
              onClick={() => setMenu({ kind: 'more' })}
            >
              <MoreIcon />
            </button>
          </div>
        </header>

        <label className="search">
          <SearchIcon />
          <input
            type="search"
            className="field"
            placeholder="Search titles"
            aria-label="Search notes by title"
            enterKeyHint="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {searching && (
            <button type="button" aria-label="Clear search" onClick={() => setSearch('')}>
              <CloseIcon />
            </button>
          )}
        </label>

        {!tutorialSeen && (
          <div className="tour-card" role="note">
            <TutorialIcon />
            <p>New here? Take the one-minute tour.</p>
            <button type="button" className="solid-button" onClick={() => setMenu({ kind: 'tutorial' })}>
              Show me
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Not now"
              onClick={() => useSettings.getState().set({ tutorialSeen: true })}
            >
              <CloseIcon />
            </button>
          </div>
        )}

        <nav className="chips" aria-label="Folders">
          <Chip label="All notes" selected={folderId === null} onPress={() => prefs.setFolder(null)} />
          {folders.map((f) => (
            <Chip
              key={f.id}
              label={f.name}
              selected={folderId === f.id}
              onPress={() => prefs.setFolder(f.id)}
              onHold={() => setMenu({ kind: 'folder', id: f.id })}
            />
          ))}
          <button
            type="button"
            className="chip chip--add"
            aria-label="New folder"
            onClick={() => setMenu({ kind: 'new-folder' })}
          >
            <PlusIcon />
          </button>
        </nav>

        {notes !== null && shown.length === 0 ? (
          <div className="library__empty">
            <p className="hint__title">
              {searching ? 'Nothing found' : total === 0 ? 'No notes yet' : 'This folder is empty'}
            </p>
            <p className="hint__body">
              {searching ? `No title contains “${search.trim()}”.` : 'Tap New note to start writing.'}
            </p>
          </div>
        ) : (
          <ul className="grid">
            <AnimatePresence mode="popLayout" initial={false}>
              {shown.map((n) => (
                <Card
                  key={n.id}
                  note={n}
                  thumb={thumbs[n.id]}
                  changedOn={changed[n.id]?.from}
                  onOpen={(rect) => onOpen(n.id, rect)}
                  onMenu={() => setMenu({ kind: 'note', id: n.id })}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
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

      <AnimatePresence>
        {deleted && (
          <motion.div
            className="toast glass"
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
            transition={SPRING}
          >
            <span>Deleted “{deleted.title}”</span>
            <button type="button" onClick={() => void undoDelete()}>
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {message && !deleted && (
          <motion.div
            className="toast toast--plain glass"
            role="status"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, transition: { duration: 0.15 } }}
            transition={SPRING}
          >
            <span>{message}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <input
        ref={fileRef}
        type="file"
        accept=".json,.pdf,application/json,application/pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importFile(file);
        }}
      />

      <AnimatePresence>
        {menu?.kind === 'more' && (
          <Sheet key="more" title="Library" onClose={() => setMenu(null)}>
            <div className="rows">
              <Row
                icon={<TutorialIcon />}
                label="Tutorial: what you can do"
                onPress={() => setMenu({ kind: 'tutorial' })}
              />
              <Row
                icon={<HandoffIcon />}
                label="Hand off notes to another device"
                onPress={() => setMenu({ kind: 'handoff', ids: null })}
              />
              <Row
                icon={<ReceiveIcon />}
                label="Receive notes from another device"
                onPress={() => setMenu({ kind: 'receive' })}
              />
              <Row icon={<SaveIcon />} label="Back up all notes" onPress={() => void backUp()} />
              <Row
                icon={<ImportIcon />}
                label="Import notes, a backup or a PDF"
                onPress={() => {
                  setMenu(null);
                  fileRef.current?.click();
                }}
              />
              <Row icon={<SettingsIcon />} label="Settings" onPress={() => setMenu({ kind: 'settings' })} />
              {folder && (
                <Row
                  icon={<FolderIcon />}
                  label={`Folder “${folder.name}”`}
                  onPress={() => setMenu({ kind: 'folder', id: folder.id })}
                />
              )}
            </div>
            <p className="sheet__note">
              A PDF opens as a new note to write on. A backup is one file holding every note, folder and picture.
              Importing never removes anything: it adds notes and replaces only older copies of the same note.
            </p>
          </Sheet>
        )}
        {menu?.kind === 'settings' && (
          <Sheet key="settings" title="Settings" onClose={() => setMenu(null)}>
            <SettingsPanel
              onHandwriting={() => setMenu({ kind: 'handwriting' })}
              onTutorial={() => setMenu({ kind: 'tutorial' })}
            />
          </Sheet>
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
        {menu?.kind === 'handwriting' && (
          <HandwritingSetup key="handwriting" onClose={() => setMenu({ kind: 'settings' })} />
        )}
        {menu?.kind === 'handoff' && (
          <Sheet
            key={`handoff-${menu.to ?? ''}`}
            title={menu.to ? 'Send to your other device' : 'Hand off to another device'}
            onClose={() => setMenu(null)}
          >
            <HandoffPanel
              noteIds={menu.ids}
              to={menu.to}
              notes={(notes ?? []).filter((n) => !n.deletedAt)}
              onClose={() => setMenu(null)}
            />
          </Sheet>
        )}
        {menu?.kind === 'join' && (
          <Sheet key={`join-${menu.code}`} title="Join a live board" onClose={() => setMenu(null)}>
            <JoinPanel
              code={menu.code}
              onOpen={(id) => onOpen(id)}
              onOpenLive={(note) => onOpenLive?.(note)}
              onClose={() => setMenu(null)}
            />
          </Sheet>
        )}
        {menu?.kind === 'receive' && (
          <Sheet key={`receive-${menu.code ?? ''}`} title="Receive from another device" onClose={() => setMenu(null)}>
            <ReceivePanel
              initialCode={menu.code}
              onReceived={() => void refreshPictures()}
              onSendTo={(code) => setMenu({ kind: 'handoff', ids: null, to: code })}
              onJoin={(code) => setMenu({ kind: 'join', code })}
              onClose={() => setMenu(null)}
            />
          </Sheet>
        )}
        {menu?.kind === 'new-note' && (
          <Sheet key="new-note" title="New note" onClose={() => setMenu(null)}>
            <NewNotePanel onCreate={(kind) => void createAs(kind, menu.from)} />
          </Sheet>
        )}
        {menuNote && (
          <NoteMenu
            key="note"
            note={menuNote}
            folders={folders}
            onClose={() => setMenu(null)}
            onRename={(title) => act(updateNote(menuNote.id, { title }))}
            onPin={() => act(updateNote(menuNote.id, { pinned: !menuNote.pinned }))}
            onDuplicate={() => act(duplicateNote(menuNote.id))}
            onHandoff={() => setMenu({ kind: 'handoff', ids: [menuNote.id] })}
            onCopyAs={(kind) => act(copyNoteAs(menuNote.id, kind, newPageOptions()))}
            onMove={(to) => act(updateNote(menuNote.id, { folderId: to }))}
            onNewFolder={() => setMenu({ kind: 'new-folder', moveNoteId: menuNote.id })}
            onDelete={() => void remove(menuNote)}
          />
        )}
        {menuFolder && (
          <FolderMenu
            key="folder"
            folder={menuFolder}
            onClose={() => setMenu(null)}
            onRename={(name) => act(renameFolder(menuFolder.id, name))}
            onDelete={() => {
              if (prefs.folderId === menuFolder.id) prefs.setFolder(null);
              void act(deleteFolder(menuFolder.id));
            }}
          />
        )}
        {menu?.kind === 'new-folder' && (
          <Sheet key="new-folder" title="New folder" onClose={() => setMenu(null)}>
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
          </Sheet>
        )}
        {menu?.kind === 'sort' && (
          <Sheet key="sort" title="Sort by" onClose={() => setMenu(null)}>
            <div className="rows" role="radiogroup" aria-label="Sort by">
              {SORTS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  role="radio"
                  className="row"
                  aria-checked={prefs.sort === s.value}
                  onClick={() => {
                    prefs.setSort(s.value);
                    setMenu(null);
                  }}
                >
                  <span className="row__label">{s.label}</span>
                  {prefs.sort === s.value && <CheckIcon />}
                </button>
              ))}
            </div>
            <p className="sheet__note">Pinned notes always stay first.</p>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  );
}

function Toggle({
  label,
  note,
  value,
  onChange,
}: {
  label: string;
  note?: string;
  value: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="row row--switch"
      aria-checked={value}
      onClick={() => onChange(!value)}
    >
      <span className="row__label">
        {label}
        {note && <small>{note}</small>}
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}

/** What touched the screen last, so a pen that is not recognised can be spotted. */
function InputCheck() {
  const last = useSyncExternalStore(lastInput.subscribe, lastInput.get);
  if (!last) return <>Last input: none yet. Touch the screen with a finger or the pen to check it.</>;
  const what = last.pen ? 'pen' : last.type === 'touch' ? 'finger' : last.type;
  const detail = last.pen
    ? ` (reported as ${last.type}, pressure ${last.pressure}, tilt ${last.tilt}°)`
    : ` (reported as ${last.type})`;
  return (
    <>
      Last input: {what}
      {detail}.
    </>
  );
}

function SettingsPanel({ onHandwriting, onTutorial }: { onHandwriting(): void; onTutorial(): void }) {
  const s = useSettings();
  const mineReady = useHandwriting((h) => h.ready);
  return (
    <>
      <p className="sheet__label">New notes</p>
      <Segmented<'ask' | 'canvas' | 'pages'>
        label="New notes start as"
        value={s.newNotes}
        options={[
          { value: 'ask', label: 'Ask each time' },
          { value: 'canvas', label: 'Canvas' },
          { value: 'pages', label: 'Pages' },
        ]}
        onChange={(newNotes) => s.set({ newNotes })}
      />
      {s.newNotes === 'pages' && (
        <Segmented<PageSize>
          label="Page size for new notes"
          value={s.newPageSize}
          options={PAGE_SIZE_OPTIONS}
          onChange={(newPageSize) => s.set({ newPageSize })}
        />
      )}
      <p className="sheet__note">
        A note is an endless canvas or a set of pages for good. Pages suit lessons and study: A4 or A3 sheets with
        school paper, page numbers and a PDF that prints true to size. To change a note's kind, use Copy as pages or
        Copy as canvas in its menu.
      </p>
      <div className="rows">
        <Toggle
          label="Left-handed layout"
          note="Side controls move to the right on wide screens"
          value={s.leftHanded}
          onChange={(leftHanded) => s.set({ leftHanded })}
        />
      </div>
      <p className="sheet__label">Neat handwriting</p>
      <Segmented<NeatSetting>
        label="Neat handwriting"
        value={s.neat}
        options={NEAT_LEVELS}
        onChange={(neat) => s.set({ neat })}
      />
      <p className="sheet__note">
        Tidies your own writing as you go: shaky lines smooth out, and each word settles onto the line at an even size,
        slant and spacing. Nothing is read or sent anywhere. With Write as letters on too, the letters line up the same
        way.
      </p>
      <div className="rows">
        <Toggle
          label="Write as letters"
          note="Each word you write is read and redrawn in a neat handwriting font"
          value={s.letters}
          onChange={(letters) => s.set({ letters })}
        />
      </div>
      {s.letters && (
        <>
          <Segmented<LetterLangSetting>
            label="Language for letters"
            value={s.lettersLang}
            options={LETTER_LANGS}
            onChange={(lettersLang) => s.set({ lettersLang })}
          />
          <Segmented<LetterStyle>
            label="Letter style"
            value={s.letterStyle === 'mine' && !mineReady ? 'print' : s.letterStyle}
            options={LETTER_STYLES.filter((o) => o.value !== 'mine' || mineReady)}
            onChange={(letterStyle) => s.set({ letterStyle })}
          />
          <div className="rows">
            <Toggle
              label="Match my writing"
              note="Letters lean and stretch like each word as you wrote it"
              value={s.matchStyle}
              onChange={(matchStyle) => s.set({ matchStyle })}
            />
            <Row
              icon={<LettersIcon />}
              label={mineReady ? 'Edit my handwriting' : 'Set up my handwriting'}
              onPress={onHandwriting}
            />
          </div>
          {!mineReady && (
            <p className="sheet__note">
              Write each letter once, and Mine draws words with your own letters. It is offered once the lowercase
              letters are done.
            </p>
          )}
          <p className="sheet__label">My words</p>
          <textarea
            className="field my-words"
            rows={2}
            placeholder="Dhruv, Glassnote, …"
            aria-label="My words: names and words to keep exactly as spelled"
            spellCheck={false}
            value={s.myWords}
            onChange={(e) => s.set({ myWords: e.target.value })}
          />
          <p className="sheet__note">
            Names and words no dictionary knows, separated by commas. When your writing looks like one of them, in
            English or German, it is kept exactly as spelled here. Both reads every word in English and German and keeps
            the reading that fits best.
          </p>
        </>
      )}
      <p className="sheet__note">
        To read your writing, the shape of each word (its pen lines only, nothing else from the note) is sent to
        Google's handwriting service. Needs a connection; offline, your writing simply stays as ink.
      </p>
      <p className="sheet__label">Gestures</p>
      <div className="rows">
        <Toggle
          label="Three-finger gestures"
          note="Swipe up to type, left and right to undo and redo, down to hide the controls"
          value={s.threeFinger}
          onChange={(threeFinger) => s.set({ threeFinger })}
        />
        <Toggle
          label="Scribble to erase"
          note="Scratch quickly over writing to rub it out"
          value={s.scribble}
          onChange={(scribble) => s.set({ scribble })}
        />
      </div>
      <div className="rows">
        <Row icon={<TutorialIcon />} label="See the tutorial" onPress={onTutorial} />
      </div>
      <dl className="gesture-list">
        <dt>One finger or pen</dt>
        <dd>Write · hold still on something to pick it up · pause at the end of a shape to tidy it</dd>
        <dt>Two fingers</dt>
        <dd>Move and zoom · tap to undo · double-tap to fit the page, again to go back</dd>
        <dt>Three fingers</dt>
        <dd>
          Tap to redo · swipe up for a text box · swipe left / right to undo / redo · swipe down to hide the controls
        </dd>
        <dt>Scribble</dt>
        <dd>A quick scratch over writing erases it</dd>
      </dl>
      <p className="sheet__note">
        Some phones use three-finger swipes themselves (OnePlus takes a screenshot on a swipe down; iPad undoes). Turn
        that off in the device's settings, or switch these off here.
      </p>
      <p className="sheet__label">Visual effects</p>
      <Segmented<EffectsSetting>
        label="Visual effects"
        value={s.effects}
        options={EFFECTS}
        onChange={(effects) => s.set({ effects })}
      />
      <p className="sheet__note">
        Light drops the frosted glass and keeps animations short, for smoother menus on slower tablets. Auto chooses for
        you.
      </p>
      <div className="rows">
        <Toggle
          label="Show touch readout"
          note="What the screen reports for each touch: for tuning pens and palm rejection"
          value={s.showReadout}
          onChange={(showReadout) => s.set({ showReadout })}
        />
      </div>
      <p className="sheet__label">Active stylus</p>
      <div className="rows">
        <Toggle
          label="Pen mode"
          note={
            s.penSeen
              ? 'Only the pen writes; fingers pan and zoom'
              : 'Turns on by itself the first time you use an active pen (Surface Pen, Apple Pencil, S Pen)'
          }
          value={s.stylusAuto}
          onChange={(stylusAuto) => s.set({ stylusAuto })}
        />
      </div>
      <p className="sheet__note">
        <InputCheck />
      </p>
      <p className="sheet__label">Pen touch</p>
      <SizeSlider
        label="Writes from"
        value={Math.round((s.penLift ?? 0.02) * 100)}
        min={0}
        max={Math.round(LIFT_MAX * 100)}
        step={1}
        onChange={(v) => s.set({ penLift: v / 100 })}
      />
      <p className="sheet__note">
        The pen writes only when it presses at least this hard (in % of full pressure). If ink keeps drawing when you
        lift the pen a little between letters, raise it until the line breaks in the pad below; lower it if light
        strokes go missing.
      </p>
      <PenTest liftAt={s.penLift ?? 0.02} />
      {s.penSeen && (
        <div className="rows">
          <Row
            icon={<CloseIcon />}
            label="Forget my pen"
            onPress={() => s.set({ penSeen: false, fingers: 'auto', penNoticeSeen: false })}
          />
        </div>
      )}
      {s.penSeen && (
        <>
          <p className="sheet__label">Pen side button</p>
          <Segmented<BarrelAction>
            label="Pen side button"
            value={s.barrelAction}
            options={BARREL_ACTIONS}
            onChange={(barrelAction) => s.set({ barrelAction })}
          />
          <p className="sheet__note">
            Hold the button while writing to erase or lasso; with Undo, press it while the pen hovers. The eraser end of
            a Surface Pen always erases. Apple Pencil double-tap and squeeze are not available to web pages.
          </p>
        </>
      )}
      <p className="sheet__label">Palm rejection</p>
      <Segmented<PalmLevel>
        label="Palm rejection"
        value={s.palm}
        options={PALM_LEVELS}
        onChange={(palm) => s.set({ palm })}
      />
      <p className="sheet__note">
        Palm rejection ignores touches with a large contact patch.{' '}
        {s.palm === 'off'
          ? 'Off: every touch counts.'
          : s.palm === 'strict'
            ? 'Strict: use this if your hand still leaves marks. A flat fingertip may be ignored.'
            : 'Normal suits most hands.'}
      </p>
    </>
  );
}

function Chip({
  label,
  selected,
  onPress,
  onHold,
}: {
  label: string;
  selected: boolean;
  onPress(): void;
  onHold?(): void;
}) {
  return (
    <button
      type="button"
      className="chip"
      aria-pressed={selected}
      onClick={onPress}
      onContextMenu={(e) => {
        if (!onHold) return;
        e.preventDefault();
        onHold();
      }}
    >
      <span className="chip__label">{label}</span>
    </button>
  );
}

function Card({
  note,
  thumb,
  changedOn,
  onOpen,
  onMenu,
}: {
  note: NoteMeta;
  thumb: string | undefined;
  /** Changed on another device (phone, tablet…) and not yet looked at. */
  changedOn?: string;
  onOpen(rect: DOMRect): void;
  onMenu(): void;
}) {
  const paperRef = useRef<HTMLSpanElement>(null);
  return (
    <motion.li
      className="card"
      layout
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.16 } }}
      transition={SPRING}
    >
      <motion.button
        type="button"
        className="card__open"
        whileTap={{ scale: 0.97 }}
        transition={SPRING}
        onClick={() => onOpen(paperRef.current!.getBoundingClientRect())}
        // A long press on a touchscreen arrives as a context-menu request.
        onContextMenu={(e) => {
          e.preventDefault();
          onMenu();
        }}
      >
        <span ref={paperRef} className="card__paper" style={{ background: note.paper.color }}>
          {thumb && <img src={thumb} alt="" draggable={false} />}
          {note.pinned && (
            <span className="card__pin" aria-label="Pinned">
              <PinIcon />
            </span>
          )}
        </span>
        <span className="card__title">{note.title}</span>
        {changedOn ? (
          <span className="card__when card__when--changed">
            <span className="card__dot" aria-hidden />
            Changed on your {changedOn}
          </span>
        ) : (
          <span className="card__when">{formatWhen(note.updatedAt)}</span>
        )}
      </motion.button>
      <button type="button" className="card__more" aria-label={`Options for ${note.title}`} onClick={onMenu}>
        <MoreIcon />
      </button>
    </motion.li>
  );
}

/** A panel that rises over the library; tapping outside it, or Escape, puts it away. */
function Sheet({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose(): void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal">
      <motion.div
        className="modal__scrim"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.2 }}
        onClick={onClose}
      />
      <motion.div
        className="modal__panel glass"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: 40, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 24, transition: { duration: 0.15 } }}
        transition={SPRING}
      >
        <div className="modal__head">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </motion.div>
    </div>
  );
}

function NameForm({
  label,
  initial,
  submit,
  onSubmit,
}: {
  label: string;
  initial: string;
  submit: string;
  onSubmit(name: string): void;
}) {
  const [value, setValue] = useState(initial);
  const name = value.trim();
  return (
    <form
      className="name-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name) onSubmit(name);
      }}
    >
      <input
        className="field field--boxed"
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={80}
        autoFocus
        enterKeyHint="done"
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" className="solid-button" disabled={!name}>
        {submit}
      </button>
    </form>
  );
}

function Row({
  icon,
  label,
  danger,
  onPress,
  children,
}: {
  icon: ReactNode;
  label: string;
  danger?: boolean;
  onPress(): void;
  children?: ReactNode;
}) {
  return (
    <button type="button" className={danger ? 'row row--danger' : 'row'} onClick={onPress}>
      {icon}
      <span className="row__label">{label}</span>
      {children}
    </button>
  );
}

function NoteMenu({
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
      <Sheet title="Share or export" subtitle={note.title} onClose={onClose}>
        <ExportPanel
          title={note.title}
          load={async () => {
            const loaded = await loadNote(note.id);
            return loaded && { elements: loaded.elements, paper: loaded.meta.paper };
          }}
          noteFile={() => backupBlob([note.id])}
        />
      </Sheet>
    );
  }

  if (mode === 'rename') {
    return (
      <Sheet title="Rename note" onClose={onClose}>
        <NameForm label="Title" initial={note.title} submit="Save" onSubmit={onRename} />
      </Sheet>
    );
  }

  if (mode === 'move') {
    return (
      <Sheet title="Move to" subtitle={note.title} onClose={onClose}>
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
      </Sheet>
    );
  }

  return (
    <Sheet title={note.title} subtitle={`Edited ${formatWhen(note.updatedAt)}`} onClose={onClose}>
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
    </Sheet>
  );
}

function FolderMenu({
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
      <Sheet title="Rename folder" onClose={onClose}>
        <NameForm label="Folder name" initial={folder.name} submit="Save" onSubmit={onRename} />
      </Sheet>
    );
  }

  return (
    <Sheet title={folder.name} subtitle="Folder" onClose={onClose}>
      <div className="rows">
        <Row icon={<RenameIcon />} label="Rename" onPress={() => setRenaming(true)} />
        <Row icon={<TrashIcon />} label="Delete folder" danger onPress={onDelete} />
      </div>
      <p className="sheet__note">Deleting a folder keeps its notes; they move to All notes.</p>
    </Sheet>
  );
}

/** The page choices for a new note (or a copy as pages), as last chosen. */
function newPageOptions() {
  const s = useSettings.getState();
  return {
    size: s.newPageSize,
    orientation: s.newPageOrientation,
    pattern: s.newPagePattern,
    template: s.newPageTemplate,
    flow: s.newPageFlow,
  };
}

/** Choosing what kind of note to start: an endless canvas, or pages set up as wanted. */
function NewNotePanel({ onCreate }: { onCreate(kind: 'canvas' | 'pages'): void }) {
  const s = useSettings();
  const [kind, setKind] = useState<'canvas' | 'pages'>(s.newNotes === 'canvas' ? 'canvas' : 'pages');
  return (
    <div className="new-note">
      <div className="new-note__kinds" role="radiogroup" aria-label="Kind of note">
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'canvas'}
          className="new-note__kind"
          onClick={() => setKind('canvas')}
        >
          <CanvasIcon />
          <span className="new-note__name">Endless canvas</span>
          <span className="new-note__about">Room in every direction, for ideas, maps and sketches.</span>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={kind === 'pages'}
          className="new-note__kind"
          onClick={() => setKind('pages')}
        >
          <PagesIcon />
          <span className="new-note__name">Pages</span>
          <span className="new-note__about">Real sheets with school paper, for lessons and study.</span>
        </button>
      </div>
      {kind === 'pages' && (
        <div className="new-note__pages">
          <Segmented<PageSize>
            label="Page size"
            value={s.newPageSize}
            options={PAGE_SIZE_OPTIONS}
            onChange={(newPageSize) => s.set({ newPageSize })}
          />
          <Segmented<Orientation>
            label="Orientation"
            value={s.newPageOrientation}
            options={ORIENTATION_OPTIONS}
            onChange={(newPageOrientation) => s.set({ newPageOrientation })}
          />
          <Segmented<'ruled' | 'grid' | 'dots' | 'blank'>
            label="Paper"
            value={s.newPagePattern}
            options={STYLE_OPTIONS}
            onChange={(newPagePattern) => s.set({ newPagePattern })}
          />
          <Segmented<PageTemplate>
            label="Layout of each page"
            value={s.newPageTemplate}
            options={TEMPLATE_OPTIONS}
            onChange={(newPageTemplate) => s.set({ newPageTemplate })}
          />
          <Segmented<PageFlow>
            label="Turning pages"
            value={s.newPageFlow}
            options={FLOW_OPTIONS}
            onChange={(newPageFlow) => s.set({ newPageFlow })}
          />
        </div>
      )}
      <p className="sheet__note">A note stays the kind you choose. You can make a copy as the other kind later.</p>
      <button type="button" className="solid-button new-note__create" onClick={() => onCreate(kind)}>
        Create {kind === 'pages' ? 'pages' : 'canvas'}
      </button>
    </div>
  );
}
