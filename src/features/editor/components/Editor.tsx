import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { Engine } from '@/engine/engine';
import { isDarkColor, type Paper } from '@/engine/types';
import { activePages, backdropColor } from '@/engine/pageSetup';
import { createAutosave } from '@/lib/storage/autosave';
import { DEFAULT_TITLE, deleteNote, getAsset, type LoadedNote } from '@/lib/storage/db';
import { backupBlob, describeImport, importNoteFile } from '@/lib/storage/backup';
import { toCSV, toHTML, toMarkdown, toTSV } from '@/engine/table/edit';
import {
  describePdf,
  type ImportedTable,
  importPdf,
  parseClipboardTable,
  parseTableFile,
  TABLE_FILE_TYPES,
} from '@/features/import';
import { exportNote, ExportPanel, fileName, saveFile } from '@/features/export';
import { SPRING } from '@/components/ui/motion';
import { TooltipLayer } from '@/components/ui/Tooltip';
import {
  BackChevronIcon,
  CloseIcon,
  HelpIcon,
  ImageIcon,
  MenuIcon,
  MinusIcon,
  NoteFileIcon,
  PaletteIcon,
  PasteIcon,
  PdfIcon,
  PlusIcon,
  RedoIcon,
  ShareIcon,
  TableIcon,
  UndoIcon,
} from '@/components/ui/icons';
import { addImage, firstImage } from '../images';
import { useCompact, useRoomy } from '@/hooks/layout';
import { fromPasteEvent, htmlText, isEmpty, readClipboard, type Pasted } from '../paste';
import { PaperSheet } from './EditorSheets';
import { PageStrip } from './pages/PageStrip';
import { PagePanel } from './pages/PagePanel';
import { panelTitle, PropertiesPanel } from './properties/PropertiesPanel';
import { useSettings } from '@/features/settings';
import { useTools } from '../tools';
import { setStatusBar } from '@/lib/statusBar';
import { SurfaceDark } from '@/components/ui/surface';
import { writeThumb } from '@/lib/thumbs';
import { TableBar, Toolbar } from './Toolbar';
import { Tutorial } from '@/features/tutorial';
import { ContextMenu, type MenuAt } from './ContextMenu';
import { Shortcuts } from './Shortcuts';
import { HandoffPanel } from '@/features/handoff';
import { clearLive, Guest, Host, liveBoard, LivePanel, startHosting, stopHosting, useLive } from '@/features/live';
import { FormatBar } from './properties/FormatBar';
import { FrameNameEditor, FramePanel } from './pages/FramePanel';
import { shortcutFor, type ToolKey } from '@/engine/input/shortcuts';
import { stashFor } from '@/engine/clipboard';
import { MOD as MOD_KEY } from '@/engine/input/shortcuts';
import { useMedia } from '@/hooks/layout';
import { Sheet } from '@/components/ui/Sheet';
import { Row } from '@/components/ui/Row';
import { TitleName } from './TitleName';
import { MainMenu, type ChromeSheet } from './MainMenu';
import { DebugHud } from './DebugHud';
import { PasteBox } from './PasteBox';
import { ZoomBoxBar } from './ZoomBoxBar';
import { HeaderEditor } from './pages/HeaderEditor';
import { useChangeMarks } from '../hooks/useChangeMarks';
import { useEngineSettings } from '../hooks/useEngineSettings';
import { usePageInsets } from '../hooks/usePageInsets';
import { usePassThrough } from '../hooks/usePassThrough';

// The touch readout: a switch in Settings, or ?debug / #debug in the address.
const debugInAddress = new URLSearchParams(location.search).has('debug') || location.hash === '#debug';

export function Editor({
  note,
  unsaved = false,
  temporary = false,
  onBack,
  leaveRef,
}: {
  note: LoadedNote;
  unsaved?: boolean;
  /** A live board joined to look at or work on now, never kept on this device. */
  temporary?: boolean;
  /** Return to the library. Absent when there is no library to return to. */
  onBack?: () => void;
  /** The editor puts its "save everything before leaving" routine here. */
  leaveRef?: RefObject<(() => Promise<void>) | null>;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [paper, setPaper] = useState<Paper>(note.meta.paper);
  const [title, setTitle] = useState(note.meta.title);
  const autosaveRef = useRef<ReturnType<typeof createAutosave> | null>(null);

  useEffect(() => {
    const eng = new Engine(hostRef.current!);
    // For measuring and debugging in development only; never in a build.
    if (import.meta.env.DEV) (window as unknown as { __engine?: Engine }).__engine = eng;
    eng.setAssetLoader(getAsset);
    eng.load(note.elements, note.meta.camera, note.meta.paper);
    setPaper(note.meta.paper);

    setTitle(note.meta.title);

    // Saved once writing pauses, never while the pen or a finger is down.
    const saving = createAutosave(
      note.meta,
      () => eng.snapshot(),
      1200,
      () => eng.isBusy(),
    );
    // A live board that is not kept here is never written to this device.
    const autosave = temporary ? { ...saving, schedule() {}, update() {}, flush: async () => {} } : saving;
    autosaveRef.current = autosave;
    // The library picture only needs redrawing if the drawing or the paper changed.
    let thumbStale = false;
    const offPersist = eng.onPersist((kind) => {
      if (kind !== 'camera') thumbStale = true;
      autosave.schedule(kind);
    });

    const leave = async () => {
      if (temporary) return;
      try {
        eng.settle();
        const snap = eng.snapshot();
        await autosave.flush();
        const meta = autosave.meta();
        // A note that was opened and left blank is not worth keeping.
        if (snap.elements.length === 0 && meta.title === DEFAULT_TITLE) {
          await deleteNote(meta.id);
        } else if (thumbStale) {
          thumbStale = false;
          await writeThumb(meta.id, snap.elements, snap.paper, eng.loadedImage);
        }
      } catch (err) {
        console.error('Could not finish saving the note', err);
      }
    };
    if (leaveRef) leaveRef.current = leave;
    // Android can kill a backgrounded tab without warning, so save the moment we are hidden.
    const onHide = () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    };
    const onPageHide = () => void autosave.flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);

    // Handy when poking at the app from the browser console during development.
    if (import.meta.env.DEV) (window as { __engine?: Engine }).__engine = eng;

    setEngine(eng);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      offPersist();
      if (leaveRef?.current === leave) leaveRef.current = null;
      autosaveRef.current = null;
      eng.destroy();
      void autosave.flush();
      setEngine(null);
    };
  }, [note, leaveRef, temporary]);

  // A live board: follow it while it is open here; closing it here leaves (or, for the
  // host, ends) the board.
  useEffect(() => {
    if (!engine) return;
    const id = note.meta.id;
    const board = liveBoard();
    const flush = async () => {
      engine.settle();
      await autosaveRef.current?.flush();
    };
    const off = board instanceof Guest && board.noteId === id ? board.attach(engine, flush) : null;
    return () => {
      off?.();
      const b = liveBoard();
      if (b instanceof Host && b.noteId === id) stopHosting();
      clearLive();
    };
  }, [engine, note.meta.id]);

  const rename = useCallback((next: string) => {
    const clean = next.trim() || DEFAULT_TITLE;
    setTitle(clean);
    autosaveRef.current?.update({ title: clean });
  }, []);
  useEffect(() => engine?.setNoteTitle(title), [engine, title]);

  /** The note as an importable file, with everything written so far. */
  const noteFile = useCallback(async () => {
    engine?.settle();
    await autosaveRef.current?.flush();
    return backupBlob([note.meta.id]);
  }, [engine, note]);

  const changePaper = useCallback(
    (next: Paper) => {
      setPaper(next);
      engine?.setPaper(next);
    },
    [engine],
  );

  const dark = isDarkColor(paper.color);
  const backdrop = backdropColor(paper, dark);
  useEffect(() => setStatusBar(backdrop), [backdrop]);

  return (
    <SurfaceDark.Provider value={dark}>
      <div className={dark ? 'editor surface-dark' : 'editor'} style={{ background: backdrop }}>
        <div ref={hostRef} className="canvas-host" />
        {engine && (
          <Chrome
            engine={engine}
            unsaved={unsaved}
            paper={paper}
            onPaper={changePaper}
            title={title}
            onRename={rename}
            onBack={onBack}
            noteFile={unsaved ? undefined : noteFile}
            noteId={unsaved ? undefined : note.meta.id}
            boardId={note.meta.id}
            temporary={temporary}
            onHandoff={
              unsaved
                ? undefined
                : async () => {
                    engine.settle();
                    await autosaveRef.current?.flush();
                    return note.meta.id;
                  }
            }
          />
        )}
      </div>
    </SurfaceDark.Provider>
  );
}

function Chrome({
  engine,
  unsaved,
  paper,
  onPaper,
  title,
  onRename,
  onBack,
  noteFile,
  noteId,
  boardId,
  temporary,
  onHandoff,
}: {
  engine: Engine;
  unsaved: boolean;
  /** The note on screen, saved or not: for a live board. */
  boardId: string;
  temporary?: boolean;
  /** The saved note being edited, for marks of changes made on another device. */
  noteId?: string;
  paper: Paper;
  onPaper(paper: Paper): void;
  title: string;
  onRename(title: string): void;
  onBack?: () => void;
  noteFile?: () => Promise<Blob>;
  /** Save the note, then give its id to hand it to another device. */
  onHandoff?: () => Promise<string>;
}) {
  const state = useSyncExternalStore(engine.subscribe, engine.getState);
  /** The note being handed to another device. */
  const [handoffId, setHandoffId] = useState<string | null>(null);
  const live = useLive();
  const onBoard = live.role !== null && live.noteId === boardId;
  const viewOnly = onBoard && live.role === 'guest' && live.rights === 'view' && live.stage === 'live';
  const [liveOpen, setLiveOpen] = useState(false);
  /** Ended or left while open here: what happened, until the person moves on. */
  const boardOver =
    live.role === 'guest' && (live.stage === 'ended' || live.stage === 'removed') && live.noteId === boardId;
  // The board ended, or the host took this person off it: out of the board, back to the notes.
  useEffect(() => {
    if (boardOver && onBack) onBack();
  }, [boardOver]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Changes another device made to this note, outlined until cleared. */
  const { changes, changeAt, stepChange, clearChanges } = useChangeMarks(engine, noteId);

  const onPages = !!state.page;
  const roomy = useRoomy();
  const compact = useCompact();
  const pagePanelOpen = useSettings((s) => s.pagePanel ?? true);
  const propsPinned = useSettings((s) => s.propsPanel ?? true);
  const leftHanded = useSettings((s) => s.leftHanded);
  const showPagePanel = onPages && roomy;
  const hasFrames = useSyncExternalStore(engine.subscribe, () => engine.getState().frames > 0);
  const showFramePanel = !onPages && roomy && hasFrames;
  /** On phones the options panel opens on demand; on roomy screens it stays out. */
  const [propsOpen, setPropsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tutorial, setTutorial] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  /** A mouse or trackpad is about: hints speak of scrolling, not fingers. */
  const finePointer = useMedia('(hover: hover) and (pointer: fine)');
  const roomyRef = useRef(roomy);
  roomyRef.current = roomy;

  usePageInsets(engine, { onPages, roomy, compact, propsPinned, showPagePanel, pagePanelOpen, leftHanded });
  const tools = useTools();
  const [sheet, setSheet] = useState<ChromeSheet | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLInputElement>(null);
  const tableRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  const statusTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(statusTimer.current), []);

  const addPdf = async (file: File) => {
    clearTimeout(statusTimer.current);
    setStatus('Opening the PDF…');
    let text: string;
    try {
      const result = await importPdf(file, (done, total) =>
        setStatus(`Reading page ${Math.min(done + 1, total)} of ${total}`),
      );
      engine.insertPages(result.pages);
      text = describePdf(result);
    } catch (err) {
      console.error('Could not read the PDF', err);
      text = 'That PDF could not be read';
    }
    setStatus(text);
    statusTimer.current = setTimeout(() => setStatus(''), 3500);
  };

  const pasteDataRef = useRef<((data: Pasted, at?: { x: number; y: number }) => void) | null>(null);
  /** Where on the page the Paste menu is showing; null when it is not. */
  /** Where the context menu is showing (and the paste box pastes to); null when not. */
  const [pasteAt, setPasteAt] = useState<MenuAt | null>(null);
  const pasteAtRef = useRef(pasteAt);
  pasteAtRef.current = pasteAt;
  /** The clipboard could not be read: a box to paste into with the phone's own menu. */
  const [pasteBox, setPasteBox] = useState(false);
  /** Writing from before pages were strict lies outside them: offer to bring it on. */
  const [outside, setOutside] = useState(false);
  /** The frame being renamed. */
  const [frameName, setFrameName] = useState<{ id: string; name: string } | null>(null);
  /** The page whose header is being changed. */
  const [headerPage, setHeaderPage] = useState<number | null>(null);
  const say = (text: string, ms = 3500) => {
    clearTimeout(statusTimer.current);
    setStatus(text);
    statusTimer.current = setTimeout(() => setStatus(''), ms);
  };

  /** A table brought in: on the page, selected, and a word about what came across. */
  const placeTable = (table: ImportedTable | null, at?: { x: number; y: number }) => {
    if (!table) return say('No table found there');
    const el = engine.insertTable(table, at);
    if (!el) return say('That table was empty');
    const size = `${el.rows.length} × ${el.colWidths.length}`;
    say(table.truncated ? `Table added (${size}); the rest was too large to bring in` : `Table added: ${size}`);
  };

  const closePaste = () => {
    setPasteAt(null);
    setPasteBox(false);
    engine.dismissPasteMenu();
  };

  /** Whatever was copied, on the page: a picture, a table, or else the text in a text box. */
  const pasteData = (data: Pasted, at?: { x: number; y: number }) => {
    closePaste();
    if (data.image) {
      void addImage(engine, data.image, at).then(
        () => say('Picture added', 2000),
        (err) => {
          console.error('Could not add the picture', err);
          say('That picture could not be added');
        },
      );
      return;
    }
    const table = parseClipboardTable(data.html, data.text);
    if (table) return placeTable(table, at);
    const text = data.text ?? (data.html ? htmlText(data.html) : '');
    if (text.trim() && engine.insertText(text, at)) return say('Text added', 2000);
    say('Nothing to paste. Copy some text, a table or a picture first.');
  };

  pasteDataRef.current = pasteData;

  /** Phones have no paste key on a canvas: read the clipboard when asked, or offer a box. */
  const pasteFromClipboard = async (at?: { x: number; y: number }) => {
    try {
      const data = await readClipboard();
      // Things copied here come back as themselves.
      const own = stashFor(data.text);
      if (own) {
        closePaste();
        return engine.pasteElements(own, at);
      }
      if (isEmpty(data)) {
        closePaste();
        return say('Nothing to paste. Copy some text, a table or a picture first.');
      }
      pasteData(data, at);
    } catch (err) {
      // Not allowed to read it: the phone's own Paste works in a box.
      console.info('Clipboard not readable here; offering a paste box', err);
      setPasteAt(at ? { onObject: false, ...at } : pasteAtRef.current);
      setPasteBox(true);
    }
  };

  const addTableFile = async (file: File) => {
    try {
      placeTable(await parseTableFile(file));
    } catch (err) {
      console.error('Could not read the table', err);
      say(err instanceof Error ? err.message : 'That table could not be read');
    }
  };

  /** Copy the selected table so it pastes into Notion, Sheets or Docs as a table. */
  const copyTable = async () => {
    const t = engine.selectedTable();
    if (!t) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([toHTML(t)], { type: 'text/html' }),
            'text/plain': new Blob([toTSV(t)], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(toTSV(t));
      }
      say('Table copied');
    } catch (err) {
      console.error('Could not copy the table', err);
      say('The table could not be copied here');
    }
  };

  /** Save the selected table as CSV or Markdown. */
  const saveTable = async (kind: 'csv' | 'md') => {
    const t = engine.selectedTable();
    if (!t) return;
    const text = kind === 'csv' ? '\uFEFF' + toCSV(t) : toMarkdown(t) + '\n';
    const blob = new Blob([text], { type: kind === 'csv' ? 'text/csv' : 'text/markdown' });
    const base = `${title || DEFAULT_TITLE} table`;
    try {
      const done = await saveFile(fileName(base, kind), blob);
      if (done === 'saved') say(kind === 'csv' ? 'Saved as CSV' : 'Saved as Markdown');
    } catch (err) {
      // Some places only accept some kinds of file: a .txt still opens anywhere.
      if ((err as { code?: string } | null)?.code === 'rejected_extension') {
        await saveFile(fileName(base, `${kind}.txt`), blob);
        say(`Saved as .${kind}.txt: rename it to .${kind} to open it as a table`, 5000);
      } else {
        console.error('Could not save the table', err);
        say('The table could not be saved');
      }
    }
  };

  /** A note or backup file joins the library, as it would from there; this note stays open. */
  const addNoteFile = async (file: File) => {
    clearTimeout(statusTimer.current);
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return addPdf(file);
    let text: string;
    try {
      text = `Library: ${describeImport(await importNoteFile(file))}`;
    } catch (err) {
      console.error('Import failed', err);
      text = err instanceof Error ? err.message : 'That file could not be imported';
    }
    setStatus(text);
    statusTimer.current = setTimeout(() => setStatus(''), 3500);
  };

  const pick = (input: RefObject<HTMLInputElement | null>) => {
    setSheet(null);
    input.current?.click();
  };

  /** A tool picked by its key. */
  const pickTool = (tool: ToolKey) => {
    const t = useTools.getState();
    switch (tool) {
      case 'lock':
        return t.setLockTool(!t.lockTool);
      case 'picture':
        return pick(fileRef);
      case 'frame':
        // On pages notes, the pages are the frames.
        if (engine.getState().page) return;
        return t.setActive('frame');
      case 'rect':
      case 'diamond':
      case 'ellipse':
      case 'arrow':
      case 'line':
      case 'text':
      case 'sticky':
        t.setActive('add');
        return t.setAddKind(tool);
      default:
        return t.setActive(tool);
    }
  };
  const pickToolRef = useRef(pickTool);
  pickToolRef.current = pickTool;

  /** Copy the selection from the menu: through the page's own copy, else the clipboard. */
  const copyFromMenu = (cut: boolean) => {
    let done = false;
    try {
      done = document.execCommand('copy');
    } catch {
      done = false;
    }
    if (!done) {
      const text = engine.copySelection(false);
      if (text !== null) void navigator.clipboard?.writeText(text).catch(() => undefined);
    }
    if (cut && !selectionRef.current?.locked) engine.deleteSelection();
  };

  /** The selection as a picture on the clipboard, to paste into other apps. */
  const copyPicture = () => {
    const els = engine.selectedElements();
    if (els.length === 0) return;
    const blob = exportNote('png', {
      elements: els,
      paper: engine.currentPaper(),
      withPaper: false,
      image: engine.loadedImage,
      assetBlob: getAsset,
    }).then((b) => b ?? new Blob());
    try {
      void navigator.clipboard
        .write([new ClipboardItem({ 'image/png': blob })])
        .then(() => say('Copied as a picture', 2000))
        .catch(() => say('Pictures cannot be copied here'));
    } catch {
      say('Pictures cannot be copied here');
    }
  };

  useEngineSettings(engine, tools, say);
  const showReadout = useSettings((s) => s.showReadout);
  const [focus, setFocus] = useState(false);

  const chromeRef = usePassThrough(engine);

  // The engine can ask for a tool change: something got selected, or a note was placed.
  useEffect(
    () =>
      engine.onRequest((req) => {
        if (req === 'pen-detected') {
          const st = useSettings.getState();
          st.set({ penSeen: true, penNoticeSeen: true });
          if (!st.penNoticeSeen && st.fingers === 'auto') {
            say('Pen mode: fingers move the page. Tap the hand to change.', 5000);
          }
          return;
        }
        if (req === 'focus') {
          setFocus((f) => !f);
          setSheet(null);
          return;
        }
        if (req === 'paper') {
          onPaper(engine.currentPaper());
          return;
        }
        if (req === 'pages-outside') {
          setOutside(true);
          return;
        }
        if (req === 'frame-name') {
          setFrameName(engine.frameToRename());
          return;
        }
        if (req === 'header-edit') {
          setHeaderPage(engine.headerToEdit());
          return;
        }
        if (req === 'context-menu') {
          const at = engine.menuPoint();
          setPasteBox(false);
          setPasteAt(at ? { ...at } : null);
          return;
        }
        if (req === 'letters-offline') {
          clearTimeout(statusTimer.current);
          setStatus("Couldn't reach the handwriting reader; your writing stays as ink");
          statusTimer.current = setTimeout(() => setStatus(''), 4500);
          return;
        }
        const t = useTools.getState();
        /** Its options come out with it: on a phone the panel opens; elsewhere it unfolds. */
        const showOptions = () => {
          if (roomyRef.current) useSettings.getState().set({ propsPanel: true });
          else setPropsOpen(true);
        };
        if (req === 'use-lasso') {
          t.setActive('lasso');
        } else if (req === 'created') {
          // Pasted things, pictures and tables are picked at once, with Select in hand.
          t.setActive('lasso');
          showOptions();
        } else if (req === 'placed') {
          // Made with a tool: picked at once with Select in hand, as in Excalidraw. A locked
          // tool stays for the next one; writing tools (text from a three-finger swipe) stay too.
          const making = t.active === 'add' || t.active === 'frame';
          const writing = t.active === 'pen' || t.active === 'highlighter';
          if (writing || (making && t.lockTool)) {
            engine.clearSelection();
          } else {
            t.setActive('lasso');
            showOptions();
          }
        }
        setSheet(null);
      }),
    [engine, onPaper],
  );

  // Touching the canvas, or pressing Escape, puts any open sheet away.
  useEffect(() => {
    const close = () => {
      setSheet(null);
      setMenuOpen(false);
      if (!roomyRef.current) setPropsOpen(false);
      // The Paste menu goes too.
      if (pasteAtRef.current) {
        setPasteAt(null);
        setPasteBox(false);
        engine.dismissPasteMenu();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const onCanvas = () => {
      close();
      // Touching the page also finishes typing a title.
      const focused = document.activeElement;
      if (focused instanceof HTMLInputElement) focused.blur();
    };
    engine.host.addEventListener('pointerdown', onCanvas);
    window.addEventListener('keydown', onKey);
    return () => {
      engine.host.removeEventListener('pointerdown', onCanvas);
      window.removeEventListener('keydown', onKey);
    };
  }, [engine]);

  // Pictures, tables and text can also be pasted straight in with the keyboard, and
  // things on the page copied, cut and pasted back.
  useEffect(() => {
    const typing = () => {
      // Typing somewhere: the clipboard is for that. (The paste box handles its own.)
      const target = document.activeElement;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return true;
      return target instanceof HTMLElement && target.isContentEditable;
    };
    const onPaste = (e: ClipboardEvent) => {
      if (typing()) return;
      const own = stashFor(e.clipboardData?.getData('text/plain'));
      if (own) {
        e.preventDefault();
        engine.pasteElements(own, pasteAtRef.current ?? undefined);
        return;
      }
      const data = fromPasteEvent(e.clipboardData);
      if (isEmpty(data)) return;
      e.preventDefault();
      pasteDataRef.current?.(data, pasteAtRef.current ?? undefined);
    };
    const onCopy = (e: ClipboardEvent) => {
      if (typing() || window.getSelection()?.toString()) return;
      const text = engine.copySelection(e.type === 'cut');
      if (text === null) return;
      e.preventDefault();
      e.clipboardData?.setData('text/plain', text);
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('copy', onCopy);
    window.addEventListener('cut', onCopy);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('copy', onCopy);
      window.removeEventListener('cut', onCopy);
    };
  }, [engine]);

  // Tools by their letters, and "?" for the shortcuts. (The engine does the rest.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const cut = shortcutFor(e);
      if (!cut) return;
      if (cut.kind === 'help') {
        e.preventDefault();
        setShortcuts((open) => !open);
        return;
      }
      if (cut.kind !== 'tool') return;
      e.preventDefault();
      pickToolRef.current(cut.tool);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const selection = state.selection;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const propsTitle = panelTitle(selection);
  const showProps = !viewOnly && !!propsTitle && !sheet && !menuOpen && (roomy ? propsPinned : propsOpen);
  const toolAgain = () => {
    if (roomy) useSettings.getState().set({ propsPanel: !propsPinned });
    else setPropsOpen((open) => !open);
  };
  const openSheet = (next: ChromeSheet) => {
    setMenuOpen(false);
    setSheet((now) => (now === next ? null : next));
  };
  const zoomText = `${Math.round(state.zoom * 100)}%`;
  const fitLabel = `Zoom ${zoomText}. Tap to fit ${state.page ? 'the page' : 'everything'}`;

  const undoRedo = (
    <>
      <motion.button
        type="button"
        className="icon-button"
        aria-label="Undo"
        data-tip="Undo"
        disabled={!state.canUndo}
        whileTap={state.canUndo ? { scale: 0.86 } : undefined}
        transition={SPRING}
        onClick={() => engine.undo()}
      >
        <UndoIcon />
      </motion.button>
      <motion.button
        type="button"
        className="icon-button"
        aria-label="Redo"
        data-tip="Redo"
        disabled={!state.canRedo}
        whileTap={state.canRedo ? { scale: 0.86 } : undefined}
        transition={SPRING}
        onClick={() => engine.redo()}
      >
        <RedoIcon />
      </motion.button>
    </>
  );
  const menuButton = (
    <motion.button
      type="button"
      className="icon-button"
      aria-label="Menu"
      data-tip="Menu"
      aria-expanded={menuOpen}
      whileTap={{ scale: 0.86 }}
      transition={SPRING}
      onClick={() => {
        setSheet(null);
        setMenuOpen((open) => !open);
      }}
    >
      <MenuIcon />
    </motion.button>
  );

  return (
    <div
      className={['chrome', focus && 'chrome--focus', onPages && 'chrome--pages', compact && 'chrome--compact']
        .filter(Boolean)
        .join(' ')}
      style={{ '--desk': backdropColor(paper, isDarkColor(paper.color)) } as React.CSSProperties}
      ref={chromeRef}
    >
      {onPages && <div className="pages-bar" aria-hidden="true" />}
      {focus && (
        <motion.button
          type="button"
          className="focus-pill glass"
          aria-label="Show the controls"
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRING}
          onClick={() => setFocus(false)}
        >
          <span />
        </motion.button>
      )}
      <AnimatePresence>
        {state.isEmpty && !sheet && !showProps && (
          <motion.div
            className="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.25, duration: 0.5 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            <p className="hint__title">Start writing</p>
            <p className="hint__body">
              {finePointer
                ? `Scroll to move · ${MOD_KEY} + scroll to zoom · ? for shortcuts`
                : roomy
                  ? 'Tools are along the top · their options sit on the left'
                  : 'Two fingers move · tap a tool again for its options'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top left: the menu, and the note's title where there is room for it. */}
      {!compact && (
        <motion.div
          className="dock dock--top-left glass pill top-left"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SPRING}
        >
          {menuButton}
          {onBack && <TitleName title={title} onRename={onRename} />}
        </motion.div>
      )}

      {!viewOnly && (
        <Toolbar
          engine={engine}
          compact={compact}
          onToolAgain={toolAgain}
          onPickImage={() => pick(fileRef)}
          onPickPdf={() => pick(pdfRef)}
          zoomBox={onPages ? { open: state.zoomBox, toggle: () => engine.setZoomBox(!state.zoomBox) } : undefined}
          frames={!onPages}
        />
      )}

      {!compact && (
        <motion.div
          className="dock dock--top-right glass pill"
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SPRING}
        >
          <motion.button
            type="button"
            className="icon-button"
            aria-label="Share or export"
            data-tip="Share or export"
            aria-expanded={sheet === 'export'}
            whileTap={{ scale: 0.86 }}
            transition={SPRING}
            onClick={() => openSheet('export')}
          >
            <ShareIcon />
          </motion.button>
        </motion.div>
      )}

      {/* Bottom left: zoom and history (with the menu, on phones). */}
      <div className="dock dock--bottom-left bottom-bar">
        {compact ? (
          <div className="glass pill">
            {menuButton}
            {undoRedo}
          </div>
        ) : (
          <>
            <div className="glass pill zoom-pill">
              <button
                type="button"
                className="icon-button"
                aria-label="Zoom out"
                data-tip="Zoom out"
                onClick={() => engine.zoomBy(1 / 1.25)}
              >
                <MinusIcon />
              </button>
              <button
                type="button"
                className="zoom-pill__value"
                aria-label={fitLabel}
                data-tip={state.page ? 'Fit the page' : 'Fit everything'}
                onClick={() => engine.fitContent()}
              >
                {zoomText}
              </button>
              <button
                type="button"
                className="icon-button"
                aria-label="Zoom in"
                data-tip="Zoom in"
                onClick={() => engine.zoomBy(1.25)}
              >
                <PlusIcon />
              </button>
            </div>
            <div className="glass pill">{undoRedo}</div>
          </>
        )}
      </div>

      {/* Bottom right: the page count, the options on phones, and help. */}
      <div className="dock dock--bottom-right bottom-bar">
        {compact && (
          <button type="button" className="glass zoom-chip" aria-label={fitLabel} onClick={() => engine.fitContent()}>
            {zoomText}
          </button>
        )}
        {state.page && (
          <button
            type="button"
            className="glass page-count"
            aria-label={`Page ${state.page.index + 1} of ${state.page.count}. Show all pages`}
            data-tip="All pages"
            aria-expanded={sheet === 'pages'}
            onClick={() => openSheet('pages')}
          >
            {state.page.index + 1} / {state.page.count}
          </button>
        )}
        {compact && propsTitle && (
          <button
            type="button"
            className="glass icon-button round-button"
            aria-label={propsOpen ? 'Hide the options' : `Options: ${propsTitle}`}
            aria-pressed={propsOpen}
            onClick={() => {
              setSheet(null);
              setPropsOpen((open) => !open);
            }}
          >
            <PaletteIcon />
          </button>
        )}
        {!compact && (
          <button
            type="button"
            className="glass icon-button round-button"
            aria-label="Help: shortcuts and tutorial"
            data-tip="Help"
            data-key="?"
            onClick={() => setShortcuts(true)}
          >
            <HelpIcon />
          </button>
        )}
      </div>

      <AnimatePresence>
        {menuOpen && (
          <MainMenu
            key="menu"
            up={compact}
            title={title}
            onRename={onRename}
            onBack={onBack}
            pages={onPages}
            paper={paper}
            onPaper={onPaper}
            onSheet={openSheet}
            onTutorial={() => {
              setMenuOpen(false);
              setTutorial(true);
            }}
            onHandoff={
              onHandoff
                ? () => {
                    setMenuOpen(false);
                    void onHandoff().then(setHandoffId);
                  }
                : undefined
            }
            onInvite={
              onHandoff && !(onBoard && live.role === 'guest')
                ? () => {
                    setMenuOpen(false);
                    if (!onBoard)
                      startHosting(boardId, engine, async () => {
                        await onHandoff();
                      });
                    setLiveOpen(true);
                  }
                : undefined
            }
            onShortcuts={
              compact
                ? undefined
                : () => {
                    setMenuOpen(false);
                    setShortcuts(true);
                  }
            }
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showProps && propsTitle && (
          <PropertiesPanel
            key="props"
            engine={engine}
            selection={selection}
            title={propsTitle}
            roomy={roomy}
            onExport={() => openSheet('export')}
            onClose={() => (roomy ? useSettings.getState().set({ propsPanel: false }) : setPropsOpen(false))}
          />
        )}
      </AnimatePresence>
      {roomy && !propsPinned && propsTitle && !sheet && !menuOpen && (
        <button
          type="button"
          className="props-tab glass"
          aria-label={`Show the options: ${propsTitle}`}
          data-tip="Show the options"
          onClick={() => useSettings.getState().set({ propsPanel: true })}
        >
          <PaletteIcon />
        </button>
      )}

      <AnimatePresence>
        {sheet === 'pages' ? (
          <PageStrip
            key="pages"
            engine={engine}
            onClose={() => setSheet(null)}
            onHeader={(i) => {
              setSheet(null);
              setHeaderPage(i);
            }}
          />
        ) : sheet === 'export' ? (
          <Sheet key="export" anchor="top" label="Share or export">
            <ExportPanel
              title={title}
              load={() => {
                engine.settle();
                const snap = engine.snapshot();
                return { elements: snap.elements, paper: snap.paper, ready: engine.loadedImage };
              }}
              selected={selection ? () => engine.selectedElements() : undefined}
              pagesSetup={() => {
                const setup = activePages(engine.currentPaper());
                return setup ? { count: engine.pageRects().length, size: setup.size } : null;
              }}
              noteFile={noteFile}
            />
          </Sheet>
        ) : sheet === 'import' ? (
          <Sheet key="import" anchor="left" label="Import" className="import-sheet">
            <div className="rows">
              <Row icon={<ImageIcon />} label="Picture" onPress={() => pick(fileRef)} />
              <Row icon={<PdfIcon />} label="PDF pages" onPress={() => pick(pdfRef)} />
              <Row icon={<TableIcon />} label="Table: CSV, Excel or Markdown" onPress={() => pick(tableRef)} />
              <Row
                icon={<PasteIcon />}
                label="Paste text, a table or a picture"
                onPress={() => {
                  setSheet(null);
                  void pasteFromClipboard();
                }}
              />
              <Row icon={<NoteFileIcon />} label="Glassnote note or backup" onPress={() => pick(noteRef)} />
            </div>
            <p className="sheet__note">
              Pictures, PDF pages and tables land on this page. Copy a table in Notion, Sheets or Docs and paste it
              here, or press and hold on the page to paste. A note or backup file is added to your library.
            </p>
          </Sheet>
        ) : sheet === 'paper' ? (
          <PaperSheet key="paper" paper={paper} onChange={onPaper} onPages={() => setSheet('pages')} />
        ) : null}
      </AnimatePresence>

      <input
        ref={fileRef}
        id="picture-input"
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const file = firstImage(e.target.files);
          e.target.value = '';
          if (file) {
            void addImage(engine, file).catch((err) => console.error('Could not add the picture', err));
          }
        }}
      />

      <input
        ref={pdfRef}
        type="file"
        accept="application/pdf,.pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void addPdf(file);
        }}
      />

      <AnimatePresence>
        {selection?.table && !sheet && (
          <TableBar
            key="table"
            engine={engine}
            selection={selection}
            onCopy={() => void copyTable()}
            onSave={(kind) => void saveTable(kind)}
          />
        )}
      </AnimatePresence>

      <input
        ref={tableRef}
        type="file"
        accept={TABLE_FILE_TYPES}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void addTableFile(file);
        }}
      />

      <input
        ref={noteRef}
        type="file"
        accept=".json,application/json,.pdf,application/pdf"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void addNoteFile(file);
        }}
      />

      <AnimatePresence>
        {pasteAt && !pasteBox && (
          <ContextMenu
            key="context-menu"
            engine={engine}
            at={pasteAt}
            selection={selection}
            pages={onPages}
            onCopy={copyFromMenu}
            onPaste={() => void pasteFromClipboard(pasteAt)}
            onCopyPicture={copyPicture}
            onPaper={() => openSheet('paper')}
            onExport={() => openSheet('export')}
            onRename={setFrameName}
            onClose={() => {
              setPasteAt(null);
              engine.dismissPasteMenu();
            }}
          />
        )}
      </AnimatePresence>

      {pasteBox && (
        <PasteBox onPaste={(data) => pasteData(data, pasteAtRef.current ?? undefined)} onClose={closePaste} />
      )}

      <AnimatePresence>
        {(state.typing === 'text' || state.typing === 'sticky') && <FormatBar key="format" engine={engine} />}
      </AnimatePresence>

      {state.zoomBox && <ZoomBoxBar engine={engine} />}
      {showPagePanel && <PagePanel engine={engine} />}
      <AnimatePresence>
        {frameName && (
          <FrameNameEditor key="frame-name" engine={engine} frame={frameName} onClose={() => setFrameName(null)} />
        )}
      </AnimatePresence>
      {showFramePanel && <FramePanel engine={engine} onRename={setFrameName} />}
      <AnimatePresence>
        {headerPage !== null && (
          <HeaderEditor key="header" engine={engine} page={headerPage} onClose={() => setHeaderPage(null)} />
        )}
      </AnimatePresence>

      <div className="toasts">
        {onBoard && live.stage === 'live' && (
          <div className="glass notice notice--action notice--live" role="status">
            <span className="live-dot" aria-hidden />
            <span>
              Live · {live.people.length === 1 ? 'just you' : `${live.people.length} people`}
              {viewOnly && <span className="notice__count"> · View only</span>}
              {temporary && <span className="notice__count"> · not kept here</span>}
            </span>
            <button type="button" className="solid-button notice__button" onClick={() => setLiveOpen(true)}>
              People
            </button>
          </div>
        )}
        {boardOver && (
          <div className="glass notice notice--action" role="status">
            <span>
              {live.message} {live.keep === 'copy' ? 'Your copy is saved.' : ''}
            </span>
            {temporary && onBack && (
              <button type="button" className="solid-button notice__button" onClick={onBack}>
                Back to notes
              </button>
            )}
          </div>
        )}
        {changes && (
          <div className="glass notice notice--action notice--changes" role="status">
            <span className="notice__dot" aria-hidden />
            <span>
              {changes.count === 1 ? '1 change' : `${changes.count} changes`} from your {changes.from}
              {changeAt >= 0 && changes.count > 1 && (
                <span className="notice__count">
                  {' '}
                  · {changeAt + 1} of {changes.count}
                </span>
              )}
            </span>
            <button
              type="button"
              className="icon-button notice__close"
              aria-label="Previous change"
              onClick={() => stepChange(-1)}
            >
              <BackChevronIcon />
            </button>
            <button
              type="button"
              className="icon-button notice__close notice__next"
              aria-label="Next change"
              onClick={() => stepChange(1)}
            >
              <BackChevronIcon />
            </button>
            <button
              type="button"
              className="icon-button notice__close"
              aria-label="Clear the marks"
              onClick={clearChanges}
            >
              <CloseIcon />
            </button>
          </div>
        )}
        {outside && (
          <div className="glass notice notice--action" role="status">
            <span>Some writing is outside the pages</span>
            <button
              type="button"
              className="solid-button notice__button"
              onClick={() => {
                engine.bringOntoPage();
                setOutside(false);
              }}
            >
              Bring onto a page
            </button>
            <button
              type="button"
              className="icon-button notice__close"
              aria-label="Leave it"
              onClick={() => setOutside(false)}
            >
              <CloseIcon />
            </button>
          </div>
        )}

        {status && (
          <div className="glass notice notice--status" role="status">
            {status}
          </div>
        )}

        {unsaved && !temporary && (
          <div className="glass notice" role="status">
            Not saving: this browser is blocking storage
          </div>
        )}
      </div>

      <AnimatePresence>
        {liveOpen && onBoard && (
          <Sheet key="live" anchor="left" label="Live board">
            <p className="sheet__label">Live board</p>
            <LivePanel onClose={() => setLiveOpen(false)} />
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {handoffId && (
          <Sheet key="handoff" anchor="left" label="Hand off this note">
            <p className="sheet__label">Hand off this note</p>
            <HandoffPanel noteIds={[handoffId]} onClose={() => setHandoffId(null)} />
          </Sheet>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {shortcuts && (
          <Shortcuts
            key="shortcuts"
            onClose={() => setShortcuts(false)}
            onTutorial={() => {
              setShortcuts(false);
              setTutorial(true);
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {tutorial && (
          <Tutorial
            key="tutorial"
            onClose={() => {
              useSettings.getState().set({ tutorialSeen: true });
              setTutorial(false);
            }}
          />
        )}
      </AnimatePresence>

      <TooltipLayer />
      {(debugInAddress || showReadout) && <DebugHud engine={engine} lower={!compact} />}
    </div>
  );
}
