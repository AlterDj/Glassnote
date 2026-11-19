import { AnimatePresence, motion } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type RefObject,
} from 'react';
import { Engine, type DebugInfo } from '../../engine/engine';
import { isDarkColor, type Paper } from '../../engine/types';
import { activePages, backdropColor, headerDate } from '../../engine/pageSetup';
import { createAutosave } from '../../store/autosave';
import { DEFAULT_TITLE, deleteNote, getAsset, type LoadedNote } from '../../store/db';
import { backupBlob, describeImport, importNoteFile } from '../../store/backup';
import { toCSV, toHTML, toMarkdown, toTSV } from '../../engine/table/edit';
import { parseClipboardTable, parseTableFile, TABLE_FILE_TYPES, type ImportedTable } from '../../import/table';
import { fileName } from '../../export';
import { saveFile } from '../../export/save';
import { SPRING } from '../controls/controls';
import { ExportPanel } from '../export/ExportPanel';
import {
  BackChevronIcon,
  ImageIcon,
  ImportIcon,
  NoteFileIcon,
  PaperIcon,
  CloseIcon,
  PasteIcon,
  PdfIcon,
  RedoIcon,
  ShareIcon,
  TableIcon,
  UndoIcon,
} from '../icons';
import { addImage, firstImage } from '../images';
import { fromPasteEvent, htmlText, isEmpty, readClipboard, type Pasted } from '../paste';
import { describePdf, importPdf } from '../pdfImport';
import { SheetFor, type SheetId } from '../sheets/Sheets';
import { PageStrip } from '../pages/PageStrip';
import { PagePanel, useWideScreen } from '../pages/PagePanel';
import { useHandwriting } from '../state/handwriting';
import { browserLang, PALM_CONTACT, parseMyWords, useSettings } from '../state/settings';
import { toolConfig, useTools } from '../state/tools';
import { setStatusBar } from '../statusBar';
import { SurfaceDark } from '../surface';
import { writeThumb } from '../thumbs';
import { SelectionBar, TableBar, Toolbar } from '../Toolbar/Toolbar';

// The touch readout: a switch in Settings, or ?debug / #debug in the address.
const debugInAddress = new URLSearchParams(location.search).has('debug') || location.hash === '#debug';

export function Editor({
  note,
  unsaved = false,
  onBack,
  leaveRef,
}: {
  note: LoadedNote;
  unsaved?: boolean;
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
    const autosave = createAutosave(note.meta, () => eng.snapshot(), 1200, () => eng.isBusy());
    autosaveRef.current = autosave;
    // The library picture only needs redrawing if the drawing or the paper changed.
    let thumbStale = false;
    const offPersist = eng.onPersist((kind) => {
      if (kind !== 'camera') thumbStale = true;
      autosave.schedule(kind);
    });

    const leave = async () => {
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
  }, [note, leaveRef]);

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
      <div
        className={dark ? 'editor surface-dark' : 'editor'}
        style={{ background: backdrop }}
      >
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
}: {
  engine: Engine;
  unsaved: boolean;
  paper: Paper;
  onPaper(paper: Paper): void;
  title: string;
  onRename(title: string): void;
  onBack?: () => void;
  noteFile?: () => Promise<Blob>;
}) {
  const state = useSyncExternalStore(engine.subscribe, engine.getState);

  // On pages the zoom badge would sit over the page's own heading: it shows while the
  // zoom changes and fades a moment later.
  const onPages = !!state.page;
  const [zoomQuiet, setZoomQuiet] = useState(onPages);
  const zoomSeen = useRef(state.zoom);
  useEffect(() => {
    if (!onPages) {
      setZoomQuiet(false);
      return;
    }
    if (Math.abs(zoomSeen.current - state.zoom) < 0.001) {
      setZoomQuiet(true);
      return;
    }
    zoomSeen.current = state.zoom;
    setZoomQuiet(false);
    const t = setTimeout(() => setZoomQuiet(true), 1600);
    return () => clearTimeout(t);
  }, [onPages, state.zoom]);

  const wide = useWideScreen();
  const panelOpen = useSettings((s) => s.pagePanel ?? true);
  const showPanel = onPages && wide;

  // Pages settle clear of the controls: tell the engine how much of the screen they cover.
  useLayoutEffect(() => {
    const measure = () => {
      const host = engine.host.getBoundingClientRect();
      const bar = document.querySelector('.pages-bar')?.getBoundingClientRect();
      const top = bar ?? document.querySelector('.title-pill, .dock--top-right')?.getBoundingClientRect();
      const tools = document.querySelector('.toolbar')?.getBoundingClientRect();
      const panel = showPanel && panelOpen ? document.querySelector('.page-panel')?.getBoundingClientRect() : undefined;
      // On wide screens the toolbar stands up the side instead of along the bottom.
      const rail = tools && tools.height > tools.width ? tools : undefined;
      let left = 0;
      let right = 0;
      for (const side of [rail, panel]) {
        if (!side) continue;
        if (side.left - host.left < host.width / 2) left = Math.max(left, side.right - host.left + 8);
        else right = Math.max(right, host.right - side.left + 8);
      }
      engine.setViewInsets(
        top ? top.bottom - host.top + (bar ? 8 : 12) : 76,
        tools && !rail ? host.bottom - tools.top + 12 : 24,
        left,
        right,
      );
    };
    measure();
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [engine, onPages, showPanel, panelOpen]);
  const tools = useTools();
  const [sheet, setSheet] = useState<SheetId | 'export' | 'import' | 'pages' | null>(null);
  const toolSheet = sheet === 'export' || sheet === 'import' || sheet === 'pages' ? null : sheet;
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
  const [pasteAt, setPasteAt] = useState<{ x: number; y: number } | null>(null);
  const pasteAtRef = useRef(pasteAt);
  pasteAtRef.current = pasteAt;
  /** The clipboard could not be read: a box to paste into with the phone's own menu. */
  const [pasteBox, setPasteBox] = useState(false);
  /** Writing from before pages were strict lies outside them: offer to bring it on. */
  const [outside, setOutside] = useState(false);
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
      if (isEmpty(data)) {
        closePaste();
        return say('Nothing to paste. Copy some text, a table or a picture first.');
      }
      pasteData(data, at);
    } catch (err) {
      // Not allowed to read it: the phone's own Paste works in a box.
      console.info('Clipboard not readable here; offering a paste box', err);
      setPasteAt(at ?? pasteAtRef.current);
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

  // The engine does whatever the toolbar currently has selected.
  useEffect(() => {
    engine.setTool(toolConfig(tools));
  }, [engine, tools]);

  const palm = useSettings((s) => s.palm);
  useEffect(() => engine.setPalmContact(PALM_CONTACT[palm]), [engine, palm]);
  const neat = useSettings((s) => s.neat);
  useEffect(() => engine.setNeat(neat), [engine, neat]);
  const letters = useSettings((s) => s.letters);
  const lettersLang = useSettings((s) => s.lettersLang);
  const letterStyle = useSettings((s) => s.letterStyle);
  const myWordsText = useSettings((s) => s.myWords);
  const matchStyle = useSettings((s) => s.matchStyle);
  const mineReady = useHandwriting((s) => s.ready);
  useEffect(
    () =>
      engine.setLetters({
        on: letters,
        langs: lettersLang === 'both' ? ['en', 'de'] : [lettersLang],
        prefer: lettersLang === 'both' ? browserLang() : lettersLang,
        // Mine needs the lowercase letters written; until then, print stands in.
        style: letterStyle === 'mine' && !mineReady ? 'print' : letterStyle,
        myWords: parseMyWords(myWordsText),
        matchStyle,
      }),
    [engine, letters, lettersLang, letterStyle, myWordsText, matchStyle, mineReady],
  );
  const threeFinger = useSettings((s) => s.threeFinger);
  const showReadout = useSettings((s) => s.showReadout);
  const scribble = useSettings((s) => s.scribble);
  useEffect(() => engine.setGestures({ threeFinger, scribble }), [engine, threeFinger, scribble]);
  useEffect(
    () =>
      engine.setTextDefaults({
        fontSize: tools.textSize,
        font: tools.textFont,
        weight: tools.textWeight,
        color: tools.penColor,
      }),
    [engine, tools.textSize, tools.textFont, tools.textWeight, tools.penColor],
  );
  const [focus, setFocus] = useState(false);
  const stylusAuto = useSettings((s) => s.stylusAuto);
  const penSeen = useSettings((s) => s.penSeen);
  const barrelAction = useSettings((s) => s.barrelAction);
  const fingers = useSettings((s) => s.fingers);
  const penLift = useSettings((s) => s.penLift ?? 0.02);
  const fingersShown = useRef(fingers);
  useEffect(() => {
    if (fingersShown.current === fingers) return;
    fingersShown.current = fingers;
    if (fingers === 'pan') say('Fingers move the page; only the pen draws', 2500);
    else if (fingers === 'draw') say('Fingers draw too', 2500);
  }, [fingers]); // eslint-disable-line react-hooks/exhaustive-deps
  const eraserMode = tools.eraserMode;
  const eraserRadius = tools.eraserRadius;
  useEffect(
    () =>
      engine.setStylus({
        auto: stylusAuto,
        penSeen,
        barrel: barrelAction,
        eraser: { mode: eraserMode, radius: eraserRadius },
        fingers,
        liftAt: penLift,
      }),
    [engine, stylusAuto, penSeen, barrelAction, eraserMode, eraserRadius, fingers, penLift],
  );

  // While the tip is down: any control it passes under
  // fades and lets the stroke through. Done on the elements directly, since this runs
  // for every touch sample.
  const chromeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const REACH = 26;
    let targets: { el: HTMLElement; rect: DOMRect }[] = [];
    const clear = () => {
      for (const t of targets) t.el.classList.remove('is-under');
      targets = [];
    };
    const off = engine.onTouch((r) => {
      if (r.kind === 'start') {
        clear();
        const controls = chromeRef.current?.querySelectorAll<HTMLElement>('.toolbar, .dock');
        targets = [...(controls ?? [])].map((el) => ({ el, rect: el.getBoundingClientRect() }));
        return;
      }
      if (r.kind === 'end') {
        clear();
        return;
      }
      for (const { el, rect } of targets) {
        const under =
          r.x > rect.left - REACH &&
          r.x < rect.right + REACH &&
          r.y > rect.top - REACH &&
          r.y < rect.bottom + REACH;
        el.classList.toggle('is-under', under);
      }
    });
    return () => {
      off();
      clear();
    };
  }, [engine]);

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
        if (req === 'header-edit') {
          setHeaderPage(engine.headerToEdit());
          return;
        }
        if (req === 'paste-menu') {
          const at = engine.pastePoint();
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
        if (req === 'use-lasso') t.setActive('lasso');
        else if (t.active === 'add') t.returnToPrevious();
        setSheet(null);
      }),
    [engine],
  );

  // Touching the canvas, or pressing Escape, puts any open sheet away.
  useEffect(() => {
    const close = () => {
      setSheet(null);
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

  // Pictures, tables and text can also be pasted straight in with the keyboard.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      // Typing somewhere: the paste is for that. (The paste box handles its own.)
      const target = document.activeElement;
      if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) return;
      if (target instanceof HTMLElement && target.isContentEditable) return;
      const data = fromPasteEvent(e.clipboardData);
      if (isEmpty(data)) return;
      e.preventDefault();
      pasteDataRef.current?.(data, pasteAtRef.current ?? undefined);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [engine]);

  const selection = state.selection;

  return (
    <div
      className={['chrome', focus && 'chrome--focus', onPages && 'chrome--pages'].filter(Boolean).join(' ')}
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
        {state.isEmpty && !sheet && (
          <motion.div
            className="hint"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, transition: { delay: 0.25, duration: 0.5 } }}
            exit={{ opacity: 0, transition: { duration: 0.2 } }}
          >
            <p className="hint__title">Start writing</p>
            <p className="hint__body">Two fingers move · tap a tool again for its options</p>
          </motion.div>
        )}
      </AnimatePresence>

      {onBack && <TitlePill title={title} onRename={onRename} onBack={onBack} />}

      <motion.button
        type="button"
        className={
          onBack
            ? 'dock dock--top-left glass zoom-badge zoom-badge--second'
            : 'dock dock--top-left glass zoom-badge'
        }
        aria-label={`Zoom ${Math.round(state.zoom * 100)} percent. Tap to fit ${state.page ? 'the page' : 'content'}.`}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={zoomQuiet ? { opacity: 0, scale: 0.9, pointerEvents: 'none' } : { opacity: 1, scale: 1, pointerEvents: 'auto' }}
        whileTap={{ scale: 0.94 }}
        transition={SPRING}
        onClick={() => engine.fitContent()}
      >
        {Math.round(state.zoom * 100)}%
      </motion.button>

      <motion.div
        className="dock dock--top-right glass pill"
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={SPRING}
      >
        <motion.button
          type="button"
          className="icon-button"
          aria-label="Undo"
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
          disabled={!state.canRedo}
          whileTap={state.canRedo ? { scale: 0.86 } : undefined}
          transition={SPRING}
          onClick={() => engine.redo()}
        >
          <RedoIcon />
        </motion.button>
        <motion.button
          type="button"
          className="icon-button"
          aria-label="Paper"
          aria-expanded={sheet === 'paper'}
          whileTap={{ scale: 0.86 }}
          transition={SPRING}
          onClick={() => setSheet(sheet === 'paper' ? null : 'paper')}
        >
          <PaperIcon />
        </motion.button>
        <motion.button
          type="button"
          className="icon-button"
          aria-label="Import"
          aria-expanded={sheet === 'import'}
          whileTap={{ scale: 0.86 }}
          transition={SPRING}
          onClick={() => setSheet(sheet === 'import' ? null : 'import')}
        >
          <ImportIcon />
        </motion.button>
        <motion.button
          type="button"
          className="icon-button"
          aria-label="Share or export"
          aria-expanded={sheet === 'export'}
          whileTap={{ scale: 0.86 }}
          transition={SPRING}
          onClick={() => setSheet(sheet === 'export' ? null : 'export')}
        >
          <ShareIcon />
        </motion.button>
      </motion.div>

      <Toolbar
        sheet={toolSheet}
        onSheet={setSheet}
        selection={selection}
        zoomBox={onPages ? { open: state.zoomBox, toggle: () => engine.setZoomBox(!state.zoomBox) } : undefined}
      />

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
          <motion.div
            key="export"
            className="sheet sheet--top glass"
            role="dialog"
            aria-label="Share or export"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
            transition={SPRING}
          >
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
          </motion.div>
        ) : sheet === 'import' ? (
          <motion.div
            key="import"
            className="sheet sheet--top glass import-sheet"
            role="dialog"
            aria-label="Import"
            initial={{ opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
            transition={SPRING}
          >
            <div className="rows">
              <button type="button" className="row" onClick={() => pick(fileRef)}>
                <ImageIcon />
                <span className="row__label">Picture</span>
              </button>
              <button type="button" className="row" onClick={() => pick(pdfRef)}>
                <PdfIcon />
                <span className="row__label">PDF pages</span>
              </button>
              <button type="button" className="row" onClick={() => pick(tableRef)}>
                <TableIcon />
                <span className="row__label">Table: CSV, Excel or Markdown</span>
              </button>
              <button
                type="button"
                className="row"
                onClick={() => {
                  setSheet(null);
                  void pasteFromClipboard();
                }}
              >
                <PasteIcon />
                <span className="row__label">Paste text, a table or a picture</span>
              </button>
              <button type="button" className="row" onClick={() => pick(noteRef)}>
                <NoteFileIcon />
                <span className="row__label">Glassnote note or backup</span>
              </button>
            </div>
            <p className="sheet__note">
              Pictures, PDF pages and tables land on this page. Copy a table in Notion, Sheets or
              Docs and paste it here, or press and hold on the page to paste. A note or backup
              file is added to your library.
            </p>
          </motion.div>
        ) : toolSheet ? (
          <SheetFor
            key={toolSheet}
            sheet={toolSheet}
            engine={engine}
            selection={selection}
            paper={paper}
            onPaper={onPaper}
            onPickImage={() => {
              setSheet(null);
              fileRef.current?.click();
            }}
            onPickPdf={() => {
              setSheet(null);
              pdfRef.current?.click();
            }}
            onPages={() => setSheet('pages')}
          />
        ) : (
          selection && !selection.table && <SelectionBar key="selection" engine={engine} selection={selection} />
        )}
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
            void addImage(engine, file).catch((err) =>
              console.error('Could not add the picture', err),
            );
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
          <motion.button
            key="paste"
            type="button"
            className="paste-pill glass"
            style={pillPlace(engine, pasteAt)}
            initial={{ opacity: 0, scale: 0.9, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.1 } }}
            transition={SPRING}
            onClick={() => void pasteFromClipboard(pasteAt)}
          >
            <PasteIcon />
            Paste
          </motion.button>
        )}
      </AnimatePresence>

      {pasteBox && (
        <PasteBox
          onPaste={(data) => pasteData(data, pasteAtRef.current ?? undefined)}
          onClose={closePaste}
        />
      )}

      <PagePill page={state.page} zoom={state.zoom} onOpen={() => setSheet(sheet === 'pages' ? null : 'pages')} />

      {state.zoomBox && <ZoomBoxBar engine={engine} />}
      {showPanel && <PagePanel engine={engine} />}
      <AnimatePresence>
        {headerPage !== null && (
          <HeaderEditor key="header" engine={engine} page={headerPage} onClose={() => setHeaderPage(null)} />
        )}
      </AnimatePresence>

      {outside && (
        <div className="dock glass notice notice--action" role="status">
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
          <button type="button" className="icon-button notice__close" aria-label="Leave it" onClick={() => setOutside(false)}>
            <CloseIcon />
          </button>
        </div>
      )}

      {status && (
        <div className="dock glass notice notice--status" role="status">
          {status}
        </div>
      )}

      {unsaved && (
        <div className="dock glass notice" role="status">
          Not saving: this browser is blocking storage
        </div>
      )}

      {(debugInAddress || showReadout) && <DebugHud engine={engine} lower={!!onBack} />}
    </div>
  );
}

/** Back to the library, and the note's title; tap the title to change it. */
function TitlePill({
  title,
  onRename,
  onBack,
}: {
  title: string;
  onRename(title: string): void;
  onBack(): void;
}) {
  const [editing, setEditing] = useState(false);

  return (
    <motion.div
      className="dock dock--top-left glass pill title-pill"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={SPRING}
    >
      <motion.button
        type="button"
        className="icon-button"
        aria-label="Back to all notes"
        whileTap={{ scale: 0.86 }}
        transition={SPRING}
        onClick={onBack}
      >
        <BackChevronIcon />
      </motion.button>
      {editing ? (
        <input
          aria-label="Note title"
          defaultValue={title}
          maxLength={80}
          autoFocus
          enterKeyHint="done"
          onFocus={(e) => e.target.select()}
          onBlur={(e) => {
            onRename(e.target.value);
            setEditing(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') {
              e.currentTarget.value = title;
              e.currentTarget.blur();
            }
          }}
        />
      ) : (
        <button
          type="button"
          className="title-pill__name"
          aria-label={`Title: ${title}. Tap to rename.`}
          onClick={() => setEditing(true)}
        >
          {title}
        </button>
      )}
    </motion.div>
  );
}

/** Live readout of what the touchscreen reports; used to tune palm rejection on a real device. */
function DebugHud({ engine, lower }: { engine: Engine; lower: boolean }) {
  const [info, setInfo] = useState<DebugInfo | null>(null);

  // Every touch sample reports; the readout shows the latest five times a second.
  useEffect(() => {
    let latest: DebugInfo | null = null;
    engine.onDebug((d) => {
      latest = d;
    });
    const timer = setInterval(() => {
      if (latest) setInfo(latest);
      latest = null;
    }, 200);
    return () => {
      engine.onDebug(null);
      clearInterval(timer);
    };
  }, [engine]);

  const text = info
    ? [
        `type     ${info.kind}`,
        `contact  ${info.contact}px`,
        `pressure ${info.pressure}`,
        `mode     ${info.mode}`,
        `touches  ${info.pointers}`,
        `samples  ${info.samplesPerSec}/s`,
        `last     ${info.last}`,
      ].join('\n')
    : 'touch the screen';

  return (
    <div className={lower ? 'dock glass debug-hud debug-hud--second' : 'dock glass debug-hud'}>
      {text}
    </div>
  );
}

/** The Paste button sits just above where the page was held, kept on screen. */
function pillPlace(engine: Engine, at: { x: number; y: number }): React.CSSProperties {
  const r = engine.host.getBoundingClientRect();
  const x = Math.max(8, Math.min(r.left + at.x - 52, window.innerWidth - 112));
  const y = r.top + at.y - 68;
  return { left: x, top: y < 8 ? r.top + at.y + 28 : y };
}

/**
 * When the page may not read the clipboard itself, the phone's own Paste still works in a
 * box: press and hold in it, choose Paste, and what lands is put on the page.
 */
function PasteBox({ onPaste, onClose }: { onPaste(data: Pasted): void; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.focus();
  }, []);
  // Some keyboards paste by typing it in (their clipboard strip) rather than a paste event.
  const onInput = (e: React.FormEvent<HTMLDivElement>) => {
    const native = e.nativeEvent as InputEvent;
    const el = e.currentTarget;
    const typedOne = native.inputType === 'insertText' && (native.data?.length ?? 0) <= 1;
    if (typedOne) return;
    const html = el.innerHTML;
    const text = el.innerText;
    if (!text.trim() && !el.querySelector('img')) return;
    const img = el.querySelector('img');
    if (img?.src.startsWith('data:')) {
      void fetch(img.src)
        .then((r) => r.blob())
        .then((image) => onPaste({ image }));
      return;
    }
    onPaste({ image: null, html, text });
  };
  return (
    <div className="paste-box glass" role="dialog" aria-label="Paste">
      <p className="paste-box__hint">Press and hold in the box, then choose Paste.</p>
      <div
        ref={box}
        className="paste-box__field"
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-label="Paste here"
        aria-multiline="true"
        onPaste={(e) => {
          e.preventDefault();
          const data = fromPasteEvent(e.clipboardData);
          if (isEmpty(data)) return;
          onPaste(data);
        }}
        onInput={onInput}
      />
      <div className="paste-box__foot">
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Class mode: which page is in view, shown for a moment while the page moves. Tapping it
 * opens the page strip.
 */
function PagePill({ page, zoom, onOpen }: { page: { index: number; count: number } | null; zoom: number; onOpen(): void }) {
  const [shown, setShown] = useState(false);
  const first = useRef(true);
  useEffect(() => {
    if (!page) return;
    // Not on opening the note: only once it moves.
    if (first.current) {
      first.current = false;
      return;
    }
    setShown(true);
    const t = setTimeout(() => setShown(false), 1400);
    return () => clearTimeout(t);
  }, [page?.index, page?.count, zoom]);
  return (
    <AnimatePresence>
      {page && shown && (
        <motion.button
          key="page-pill"
          type="button"
          className="page-pill glass"
          aria-label={`Page ${page.index + 1} of ${page.count}. Show all pages`}
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4, transition: { duration: 0.2 } }}
          transition={SPRING}
          onClick={onOpen}
        >
          {page.index + 1} / {page.count}
        </motion.button>
      )}
    </AnimatePresence>
  );
}

/**
 * The zoom writing box's controls, along its top edge: how much it magnifies, moving
 * back and on along the line, a new line, and closing it. The box itself belongs to
 * the canvas.
 */
function ZoomBoxBar({ engine }: { engine: Engine }) {
  const [factor, setFactor] = useState(() => engine.zoomBoxFactor() ?? 3);
  const zoom = (by: number) => {
    const next = Math.max(2, Math.min(4, Math.round((factor + by) * 2) / 2));
    setFactor(next);
    engine.setZoomBoxFactor(next);
  };
  // Pressing a control must not take the pen's place in the box.
  const keep = (e: React.PointerEvent) => e.stopPropagation();
  return (
    <div className="zoom-box-bar glass" role="toolbar" aria-label="Zoom writing box" onPointerDown={keep}>
      <button type="button" className="icon-button" aria-label="Smaller" disabled={factor <= 2} onClick={() => zoom(-0.5)}>
        −
      </button>
      <span className="zoom-box-bar__factor">{factor}×</span>
      <button type="button" className="icon-button" aria-label="Bigger" disabled={factor >= 4} onClick={() => zoom(0.5)}>
        +
      </button>
      <span className="zoom-box-bar__rule" />
      <button type="button" className="icon-button" aria-label="Back along the line" onClick={() => engine.zoomBoxMove('back')}>
        ←
      </button>
      <button type="button" className="icon-button" aria-label="On along the line" onClick={() => engine.zoomBoxMove('on')}>
        →
      </button>
      <button type="button" className="icon-button" aria-label="Next line" onClick={() => engine.zoomBoxMove('line')}>
        ↵
      </button>
      <button type="button" className="icon-button" aria-label="Close the zoom writing box" onClick={() => engine.setZoomBox(false)}>
        <CloseIcon />
      </button>
    </div>
  );
}

/** Changing what a page's header says: its topic and its date. */
function HeaderEditor({ engine, page, onClose }: { engine: Engine; page: number; onClose(): void }) {
  const start = engine.pageHeader(page);
  const [topic, setTopic] = useState(start.topic);
  const [date, setDate] = useState(start.date);
  const save = () => {
    engine.setPageHeader(page, { topic: topic.trim(), date: date.trim() });
    onClose();
  };
  return (
    <motion.form
      className="sheet sheet--top glass header-editor"
      role="dialog"
      aria-label={`Header of page ${page + 1}`}
      initial={{ opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.13 } }}
      transition={SPRING}
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <p className="sheet__label">Page {page + 1} header</p>
      <label className="header-editor__field">
        <span>Topic</span>
        <input value={topic} onChange={(e) => setTopic(e.target.value)} autoFocus />
      </label>
      <label className="header-editor__field">
        <span>Date</span>
        <input value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="header-editor__foot">
        <button type="button" className="soft-button" onClick={() => setDate(headerDate())}>
          Today
        </button>
        <span />
        <button type="button" className="soft-button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="solid-button">
          Done
        </button>
      </div>
    </motion.form>
  );
}
