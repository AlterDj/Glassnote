import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { Engine } from '@/engine/engine';
import { isDarkColor, type Paper } from '@/engine/types';
import { activePages, backdropColor } from '@/engine/pageSetup';
import { TABLE_FILE_TYPES } from '@/features/import';
import { ExportPanel } from '@/features/export';
import { SPRING } from '@/components/ui/motion';
import { TooltipLayer } from '@/components/ui/Tooltip';
import { HelpIcon, PaletteIcon, ShareIcon } from '@/components/ui/icons';
import { addImage, firstImage } from '../images';
import { useCompact, useRoomy } from '@/hooks/layout';
import { PaperSheet } from './EditorSheets';
import { PageStrip } from './pages/PageStrip';
import { PagePanel } from './pages/PagePanel';
import { panelTitle, PropertiesPanel } from './properties/PropertiesPanel';
import { useSettings } from '@/features/settings';
import { useTools } from '../tools';
import { TableBar, Toolbar } from './Toolbar';
import { Tutorial } from '@/features/tutorial';
import { ContextMenu } from './ContextMenu';
import { Shortcuts } from './Shortcuts';
import { HandoffPanel } from '@/features/handoff';
import { LivePanel, startHosting, useLive } from '@/features/live';
import { FormatBar } from './properties/FormatBar';
import { FrameNameEditor, FramePanel } from './pages/FramePanel';
import { type ToolKey } from '@/engine/input/shortcuts';
import { MOD as MOD_KEY } from '@/engine/input/shortcuts';
import { useMedia } from '@/hooks/layout';
import { Sheet } from '@/components/ui/Sheet';
import { TitleName } from './TitleName';
import { MainMenu, type ChromeSheet } from './MainMenu';
import { DebugHud } from './DebugHud';
import { EditorToasts } from './EditorToasts';
import { ImportSheet } from './ImportSheet';
import { FilePicker } from './FilePicker';
import { HistoryButtons, MenuButton, ZoomPill } from './ChromeButtons';
import { PasteBox } from './PasteBox';
import { ZoomBoxBar } from './ZoomBoxBar';
import { HeaderEditor } from './pages/HeaderEditor';
import { useChangeMarks } from '../hooks/useChangeMarks';
import { useEngineSettings } from '../hooks/useEngineSettings';
import { usePageInsets } from '../hooks/usePageInsets';
import { usePassThrough } from '../hooks/usePassThrough';
import { useEditorClipboard } from '../hooks/useEditorClipboard';
import { useEditorImports } from '../hooks/useEditorImports';
import { useStatus } from '../hooks/useStatus';
import { useEngineRequests } from '../hooks/useEngineRequests';
import { useCloseSheets } from '../hooks/useCloseSheets';
import { useClipboardKeys } from '../hooks/useClipboardKeys';
import { useToolKeys } from '../hooks/useToolKeys';

// The touch readout: a switch in Settings, or ?debug / #debug in the address.
const debugInAddress = new URLSearchParams(location.search).has('debug') || location.hash === '#debug';

/** Everything around the canvas: docks, toolbar, panels, sheets, menus and notices. */
export function Chrome({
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
  const marks = useChangeMarks(engine, noteId);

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
  const statusLine = useStatus();
  const { status, say } = statusLine;
  const selection = state.selection;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const {
    pasteAt,
    setPasteAt,
    pasteAtRef,
    pasteBox,
    setPasteBox,
    pasteDataRef,
    placeTable,
    closePaste,
    pasteData,
    pasteFromClipboard,
    copyTable,
    saveTable,
    copyFromMenu,
    copyPicture,
  } = useEditorClipboard(engine, say, selectionRef, title);
  const { addPdf, addTableFile, addNoteFile } = useEditorImports(engine, statusLine, placeTable);
  /** Writing from before pages were strict lies outside them: offer to bring it on. */
  const [outside, setOutside] = useState(false);
  /** The frame being renamed. */
  const [frameName, setFrameName] = useState<{ id: string; name: string } | null>(null);
  /** The page whose header is being changed. */
  const [headerPage, setHeaderPage] = useState<number | null>(null);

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

  useEngineSettings(engine, tools, say);
  const showReadout = useSettings((s) => s.showReadout);
  const [focus, setFocus] = useState(false);

  const chromeRef = usePassThrough(engine);

  useEngineRequests(engine, {
    say,
    onPaper,
    setFocus,
    setSheet,
    setOutside,
    setFrameName,
    setHeaderPage,
    setPasteBox,
    setPasteAt,
    setPropsOpen,
    roomyRef,
  });
  useCloseSheets(engine, { setSheet, setMenuOpen, setPropsOpen, roomyRef, pasteAtRef, setPasteAt, setPasteBox });
  useClipboardKeys(engine, pasteAtRef, pasteDataRef);
  useToolKeys(pickToolRef, setShortcuts);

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

  const toggleMenu = () => {
    setSheet(null);
    setMenuOpen((open) => !open);
  };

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
          <MenuButton open={menuOpen} onPress={toggleMenu} />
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
            <MenuButton open={menuOpen} onPress={toggleMenu} />
            <HistoryButtons engine={engine} canUndo={state.canUndo} canRedo={state.canRedo} />
          </div>
        ) : (
          <>
            <ZoomPill engine={engine} zoomText={zoomText} fitLabel={fitLabel} onPage={!!state.page} />
            <div className="glass pill">
              <HistoryButtons engine={engine} canUndo={state.canUndo} canRedo={state.canRedo} />
            </div>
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
          <ImportSheet
            key="import"
            onPicture={() => pick(fileRef)}
            onPdf={() => pick(pdfRef)}
            onTable={() => pick(tableRef)}
            onPaste={() => {
              setSheet(null);
              void pasteFromClipboard();
            }}
            onNoteFile={() => pick(noteRef)}
          />
        ) : sheet === 'paper' ? (
          <PaperSheet key="paper" paper={paper} onChange={onPaper} onPages={() => setSheet('pages')} />
        ) : null}
      </AnimatePresence>

      <FilePicker
        inputRef={fileRef}
        id="picture-input"
        accept="image/*"
        choose={firstImage}
        onFile={(file) => {
          void addImage(engine, file).catch((err) => console.error('Could not add the picture', err));
        }}
      />

      <FilePicker inputRef={pdfRef} accept="application/pdf,.pdf" onFile={(file) => void addPdf(file)} />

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

      <FilePicker inputRef={tableRef} accept={TABLE_FILE_TYPES} onFile={(file) => void addTableFile(file)} />

      <FilePicker
        inputRef={noteRef}
        accept=".json,application/json,.pdf,application/pdf"
        onFile={(file) => void addNoteFile(file)}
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

      <EditorToasts
        live={live}
        onBoard={onBoard}
        viewOnly={viewOnly}
        temporary={temporary}
        boardOver={boardOver}
        onBack={onBack}
        onPeople={() => setLiveOpen(true)}
        marks={marks}
        outside={outside}
        onBringOntoPage={() => {
          engine.bringOntoPage();
          setOutside(false);
        }}
        onLeaveOutside={() => setOutside(false)}
        status={status}
        unsaved={unsaved}
      />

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
