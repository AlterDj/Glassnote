import { flipElement, hitElement, lassoHits, transformBox, transformElement, type Similarity } from './elements';
import { boundsOf, boxCorners, intersects, unionBounds } from './geometry';
import { History, Scene, type Patch } from './history';
import { layoutPages, PAGE_GAP } from './pages';
import {
  Arbiter,
  type CancelReason,
  type GestureDelta,
  type PointerDown,
  type PointerKind,
  type PointerSample,
  type SwipeDirection,
} from './input/arbiter';
import { isScribble, scribbleTargets } from './ink/scribble';
import {
  LIFT_DEFAULT,
  looksLikePen,
  noteInput,
  penContact,
  penOnlyFor,
  penPressure,
  type FingerMode,
} from './input/pen';
import {
  deleteCol,
  emptyTable,
  deleteRow,
  insertCol,
  insertRow,
  resizeCol,
  setCellText,
  toggleHeader,
  type TableChange,
} from './table/edit';
import {
  borderAt,
  CELL_PAD,
  cellAt,
  cellRect,
  cellStyle,
  layoutTable,
  toLocal,
  toWorld,
  type TableLayout,
} from './table/layout';
import {
  applyTransform,
  IDENTITY,
  isIdentity,
  isWriting,
  NEAT,
  polishLine,
  smoothStroke,
  transformMetrics,
  WordFinder,
  wordMetrics,
  WORD_PAUSE_MS,
  type FinishedWord,
  type NeatLevel,
} from './ink/neaten';
import { StrokeBuilder } from './ink/strokeBuilder';
import { readWord, type LetterLang, type Reading } from './letters/recognize';
import { canTypeset, typesetWord, type LetterStyle } from './letters/typeset';
import { AUTO_INK, DEFAULT_PAPER, PENS, resolveColor } from './pens';
import type { PaintEnv } from './render/paint';
import { Renderer, type ChangeOutlines, type Cursor, type OtherPerson } from './render/renderer';
import { applyChange, type Change } from '../live/sync';
import {
  frameFor,
  tightBounds,
  HANDLE_REACH,
  HANDLE_REACH_FINE,
  handleAt,
  resizeCursor,
  snapAngle,
  stepAngle,
  type Handle,
} from './select';
import { cornerScale, HANDLE_DIR, handlePoint, isCorner, resizeBox, stretchable } from './resize';
import { clipboardText, cloneElements, copyMarker, stashCopy } from './clipboard';
import { shortcutFor } from './input/shortcuts';
import { recognizeShape } from './shapes/recognize';
import {
  canvasMeasure,
  fitSticky,
  layoutText,
  stickyInk,
  stickyScale,
  drawnSize,
  forgetMeasurements,
  styleOf,
  TEXT_FONTS,
  type TextFont,
  LINE_HEIGHT,
  measureTextBox,
  wrapText,
} from './text';
import { erasePartial, strokeHit } from './tools/eraser';
import { rulerSide, rulerZone, settleAngle, snapToEdge, turnRuler, type Ruler } from './tools/ruler';
import {
  isDarkColor,
  newId,
  type Bounds,
  type Box,
  type ImageElement,
  type Paper,
  type SceneElement,
  type FrameElement,
  type ShapeElement,
  type ShapeStyle,
  type StickyElement,
  type StrokeElement,
  type TableCell,
  type TableElement,
  type TextElement,
  type ToolConfig,
} from './types';
import {
  PAGE_INSET,
  activePages,
  backdropColor,
  fitOnto,
  flowOf,
  ghostRect,
  headerDate,
  pageAt,
  pageCount,
  pageIndexAt,
  pageGuides,
  pageOf,
  pagePitch,
  ruleNear,
  writingLeft,
  pageRect,
  pageSize,
  pagesBounds,
  type PageHeader,
  type PageSetup,
} from './pageSetup';
import {
  advance,
  BOX_FACTOR,
  BOX_FACTOR_MAX,
  BOX_FACTOR_MIN,
  boxToWorld,
  boxZoom,
  insideBox,
  nextLine,
  nudge,
  targetAt,
  type BoxRect,
  type ZoomTarget,
} from './zoomBox';
import { alignMoves, distributeMoves, stepOrder, tidyMoves, type AlignHow, type Move } from './arrange';
import { frameOf, frameRect, hitFrame, isFrame, membersOf, nextFrameName } from './frames';
import { expandToGroups, inGroup, outerGroupOf, outOfGroup, unitsOf } from './groups';
import { snapBox, snapPoint, snapTargets, type Guide, type SnapTargets } from './snap';
import { markupOf, readMarkup, setAll, type MarkKey, type TextMark } from './richText';
import { applyStyle, selectionStyle, STICKY_PRESETS, styleFrom, type SelectionStyle, type StylePatch } from './style';
export type { SelectionStyle, StylePatch } from './style';
import { fitBounds, lerpCamera, MAX_ZOOM, panBy, screenToWorld, worldToScreen, zoomAt, type Camera } from './viewport';

export interface SelectionInfo {
  count: number;
  locked: boolean;
  /** Only sticky notes are selected, so recolouring means the note's paper colour. */
  allSticky: boolean;
  /** Text boxes or notes are selected, so the font can be changed. */
  hasText: boolean;
  /** Text boxes (not only notes) are selected, so size and weight can be changed too. */
  hasTextBoxes: boolean;
  /** One table is selected: its size, header, and the cell last tapped. */
  table: {
    rows: number;
    cols: number;
    header: boolean;
    row: number;
    col: number;
    fill: string;
    typing: boolean;
  } | null;
  /** What the selection has in common, so its options can show their current values. */
  style: SelectionStyle;
  /** How many things move as one (a group counts once); whether any of them is a group. */
  units: number;
  grouped: boolean;
  /** On a pages note: one thing can line up with its page. */
  onPages: boolean;
  /** One frame is selected: its id and name. */
  frame: { id: string; name: string } | null;
}

/** What the table buttons do, to the cell last tapped. */
export type TableAction = 'row-above' | 'row-below' | 'col-left' | 'col-right' | 'delete-row' | 'delete-col' | 'header';

/** A table to put on the page: its cells and whether the first row is a header. */
export interface TableData {
  rows: TableCell[][];
  header: boolean;
}

export interface EngineState {
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  isEmpty: boolean;
  selection: SelectionInfo | null;
  /** Whether the ruler is lying on the screen. */
  ruler: boolean;
  /** Class mode: the page in view (from 0) and how many pages there are. */
  page: { index: number; count: number } | null;
  /** The zoom writing box is open. */
  zoomBox: boolean;
  /** Typing in a text box, a note or a table cell: the formatting bar shows. */
  typing: 'text' | 'sticky' | 'cell' | null;
  /** How many frames the note has. */
  frames: number;
}

export interface DebugInfo {
  kind: string;
  contact: number;
  pressure: number;
  mode: string;
  pointers: number;
  samplesPerSec: number;
  /** The most recent thing the input was understood as. */
  last: string;
}

export type PersistKind = 'doc' | 'camera' | 'meta';

/**
 * Things the engine asks the interface to do: switch to the lasso because something
 * just got selected, or go back to the previous tool because a note or text box has
 * been placed.
 */
export type EngineRequest =
  | 'use-lasso'
  | 'placed'
  | 'letters-offline'
  | 'pen-detected'
  | 'focus'
  /** The context menu was asked for, or put away: read it with `menuPoint()`. */
  | 'context-menu'
  /** The engine changed the paper itself (a page was added): read it with `currentPaper()`. */
  | 'paper'
  /** Some writing lies outside the pages: offer `bringOntoPage()`. */
  | 'pages-outside'
  /** Something new was put on the page (pasted, a picture, a table) and selected: show it. */
  | 'created'
  /** A frame's name was double-tapped: rename it (`frameToRename()`, `renameFrame()`). */
  | 'frame-name'
  /** A page's header was tapped: edit it (`headerToEdit()`, `setPageHeader()`). */
  | 'header-edit';

/** Gestures that can be switched off, for devices whose own gestures get in the way. */
export interface GestureConfig {
  threeFinger: boolean;
  scribble: boolean;
}

/** How a text box from the three-finger swipe up looks. */
export interface TextDefaults {
  fontSize: number;
  font: TextFont;
  weight: number;
  color: string;
}

/** What an active pen's side button does. */
export type BarrelAction = 'eraser' | 'lasso' | 'undo';

export interface StylusConfig {
  /** Switch to pen mode when an active pen is used. */
  auto: boolean;
  /** A pen has been used here before, so start in pen mode. */
  penSeen: boolean;
  barrel: BarrelAction;
  /** The eraser the button and the eraser end use. */
  eraser: { mode: 'stroke' | 'precise'; radius: number };
  /** What fingers do: decided by pen detection, or chosen with the hand button. */
  fingers: FingerMode;
  /** A pen pressing less than this counts as lifted, though it may still say it is down. */
  liftAt?: number;
}

/** Write as letters: each finished word is read and redrawn in a handwriting font. */
export interface LettersConfig {
  on: boolean;
  /** The languages each word is read in; with both, the readings are weighed together. */
  langs: LetterLang[];
  /** The language to lean towards until a line shows which one it is in. */
  prefer: LetterLang;
  style: LetterStyle;
  /** Names and other words to keep exactly as spelled here. */
  myWords: string[];
  /** Lean and stretch the letters to look like each word as it was written. */
  matchStyle: boolean;
}

/** A line of words already turned into letters, for context and for lining up the next. */
interface LetterLine {
  texts: string[];
  /** The language the last word was read in: the line's language, for close calls. */
  lang: LetterLang | null;
  words: { baseline: number; xHeight: number; minX: number; maxX: number }[];
}

const newLetterLine = (): LetterLine => ({ texts: [], lang: null, words: [] });

/** While the view moves, the scene is repainted once it rests this long (ms)… */
const VIEW_SETTLE_MS = 90;
/** …and at least this often during a long, unbroken move (ms). */
const VIEW_REPAINT_MS = 250;

/** Momentum after a pan: velocity decays with this time constant (ms). */
const INERTIA_TAU = 325;
const INERTIA_MIN_SPEED = 0.08;

/** Hold-to-snap: keep the tip within this radius (px) for this long (ms). */
const HOLD_RADIUS = 6;
const HOLD_MS = 550;
/** Moving this far (px) after a snap goes back to freehand. */
const UNSNAP_RADIUS = 16;
/** Long-press to select: no travel beyond a few px for this long (ms). */
const PRESS_MS = 500;
const PRESS_SLOP = 8;
/** A lasso shorter than this (px) is a tap. */
/** A turning arrow, the cursor over the rotate handle. */
const ROTATE_CURSOR = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M19 12a7 7 0 1 1-2.1-5' stroke='white' stroke-width='4'/%3E%3Cpath d='M19 4v4h-4' stroke='white' stroke-width='4'/%3E%3Cpath d='M19 12a7 7 0 1 1-2.1-5' stroke='%231b1b1f' stroke-width='1.8'/%3E%3Cpath d='M19 4v4h-4' stroke='%231b1b1f' stroke-width='1.8'/%3E%3C/svg%3E") 10 10, grab`;

/** Whether one box lies wholly inside another. */
const within = (a: Bounds, b: Bounds) => a.minX >= b.minX && a.minY >= b.minY && a.maxX <= b.maxX && a.maxY <= b.maxY;

/** How close (screen px) an edge comes before it snaps. */
const SNAP_PX = 6;

const TAP_LENGTH = 10;
/** A touch that ends this close (px) to where it began is a tap, however much it trembled. */
const TAP_SLOP = 14;
const DOUBLE_TAP_MS = 450;
/** A laser trail stays at full strength this long after the touch lifts, then fades (ms). */
const LASER_HOLD = 350;
const LASER_FADE = 1100;
/** Decoded pictures kept in memory; the rest are re-read from storage when next seen. */
const MAX_DECODED = 14;

interface LaserTrail {
  points: number[];
  /** When the touch lifted; null while it is still down. */
  endedAt: number | null;
}

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Where the single drawing touch is, for the interface to react to: controls fade
 * when the tip passes under them.
 */
export type TouchReport =
  { kind: 'start'; x: number; y: number } | { kind: 'move'; x: number; y: number } | { kind: 'end' };

interface Transforming {
  mode: Handle;
  startX: number;
  startY: number;
  originals: SceneElement[];
  current: SceneElement[];
  frame0: Box;
  changed: boolean;
  /** Alt-dragging: these are copies, added to the page when the drag ends. */
  added?: Extract<Patch, { op: 'add' }>[];
  /** What a move or a stretch can snap to, and where the moving things began. */
  snap?: SnapTargets;
  bounds0?: Bounds;
}

interface Editing {
  id: string;
  isNew: boolean;
  original: TextElement | StickyElement | TableElement | null;
  /** The field typed into: editable markup, so words can be bold, italic and so on. */
  field: HTMLDivElement;
  /** In a table: the cell being typed into. */
  cell?: [number, number];
  /** Handwriting in that table as it was, since typing can move it with its rows. */
  inkBefore?: StrokeElement[];
}

/**
 * The drawing surface. Owns the canvases, camera, scene and input; knows nothing
 * about React. The UI reads `getState()` and calls the public methods.
 */
export class Engine {
  private tool: ToolConfig = { type: 'pen', pen: 'fountain', color: AUTO_INK, size: 3 };
  private paper: Paper = DEFAULT_PAPER;
  private fitPageOnOpen = false;
  private noteTitle = '';
  private headerEdit: number | null = null;
  /** The zoom writing box, while it is open. */
  private box: { el: HTMLDivElement; renderer: Renderer; rect: BoxRect; target: ZoomTarget; factor: number } | null =
    null;
  private boxIds = new Set<number>();
  private boxStroke = false;
  private boxInkRight = -Infinity;
  private boxDirty = false;
  /** The box's magnification, kept for the next time it opens. */
  private boxFactor = BOX_FACTOR;
  private targetDrag: { id: number; dx: number; dy: number } | null = null;
  /** The current touch began on the desk around the pages, so it writes nothing. */
  private offPage = false;
  private placeOnOpen = false;
  /** Screen space the controls cover at the top and bottom; pages settle clear of it. */
  private insets = { top: 76, bottom: 84, left: 0, right: 0 };
  /** The number of pages, worked out again when the writing changes. */
  private pageCountCache: number | null = null;

  private sceneCanvas: HTMLCanvasElement;
  private liveCanvas: HTMLCanvasElement;
  private renderer: Renderer;
  private resizeObserver: ResizeObserver;
  private arbiter: Arbiter;

  private camera: Camera = { x: 0, y: 0, zoom: 1 };
  private scene = new Scene();
  private history = new History();

  // What the current touch is doing.
  private downX = 0;
  private downY = 0;
  private builder: StrokeBuilder | null = null;
  private live: StrokeElement | null = null;
  /** The clean shape a held stroke has snapped to; committed instead of the stroke. */
  private snapped: SceneElement | null = null;
  private holdX = 0;
  private holdY = 0;
  private holdTimer: ReturnType<typeof setTimeout> | undefined;

  // Neat writing: words found as they are written, and strokes easing into their tidy form.
  private neat: NeatLevel = 'off';
  private words = new WordFinder();
  private wordTimer: ReturnType<typeof setTimeout> | undefined;
  /** `from` null: the stroke draws itself in, start to end, instead of moving. */
  private tweens = new Map<string, { from: number[] | null; to: StrokeElement; start: number; ms: number }>();
  private letters: LettersConfig = {
    on: false,
    langs: ['en', 'de'],
    prefer: 'en',
    style: 'print',
    myWords: [],
    matchStyle: true,
  };
  private letterLine: LetterLine = newLetterLine();
  /** Readings come back in any order; words are placed in the order they were written. */
  private letterQueue: Promise<void> = Promise.resolve();
  private lettersWarned = false;

  // Active pens: the tool to go back to after a button stroke, and the hover preview.
  private stylus: StylusConfig = {
    auto: true,
    penSeen: false,
    barrel: 'eraser',
    eraser: { mode: 'stroke', radius: 14 },
    fingers: 'auto',
    liftAt: LIFT_DEFAULT,
  };
  /** Pens that are still "down" but have lifted off the glass. */
  private airborne = new Set<number>();
  private heldTool: ToolConfig | null = null;
  /** The held tool was swapped for a finger in pen mode (not for a pen button). */
  private fingerHeld = false;
  /** A finger resting still in pen mode: after a moment it selects, or offers Paste. */
  private fingerHold: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  /** Where the Paste menu was asked for, on screen. */
  private pasteAt: { x: number; y: number } | null = null;
  /** The Paste menu opened under a stroke still in progress. */
  private pasteArmed = false;
  /** Pointers that are pens, whatever the browser called them. */
  private penIds = new Set<number>();
  /** The view before it moved out of the keyboard's way, and where it moved to. */
  private keyboardPan: { before: Camera; after: Camera } | null = null;

  private gestures: GestureConfig = { threeFinger: true, scribble: true };
  private textDefaults: TextDefaults = { fontSize: 22, font: 'sans', weight: 400, color: AUTO_INK };
  /** A two-finger tap waits briefly in case a second one makes it a double-tap. */
  private twoTapTimer: ReturnType<typeof setTimeout> | undefined;
  /** Where the view was before a double-tap fitted it, and what it fitted to. */
  private fitReturn: { before: Camera; fitted: Camera } | null = null;
  private strokeStartT = 0;
  /** The view the scene canvas was last painted at; it is moved, not repainted, between. */
  private viewBase: Camera | null = null;
  private viewMoved = false;
  private lastPaintT = 0;
  private settleTimer: ReturnType<typeof setTimeout> | undefined;
  /** The table cell last tapped, for the row and column buttons. */
  private activeCell: { id: string; row: number; col: number } | null = null;
  /** A column border being dragged. */
  private colDrag: {
    original: TableElement;
    current: TableElement;
    border: number;
    startX: number;
    inkBefore: StrokeElement[];
  } | null = null;
  private penButtons = 0;
  private hover: { x: number; y: number; r: number; color: string } | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;
  private tweenRaf = 0;
  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  /** An eraser drag in progress: everything it has changed so far, and where it last was. */
  private erasing: { patches: Patch[]; x: number; y: number } | null = null;
  private cursor: Cursor | null = null;
  private shapeDraft: ShapeElement | null = null;
  /** A frame being dragged out. */
  private frameDraft: FrameElement | null = null;
  /** The frame whose name is being changed. */
  private frameToName: string | null = null;
  private lasso: number[] | null = null;
  private lassoLength = 0;
  private transforming: Transforming | null = null;

  private selection: string[] = [];
  private frame: Box | null = null;
  private lastTap = { id: '', t: 0 };
  private editing: Editing | null = null;

  private laser: LaserTrail[] = [];
  private laserLive: LaserTrail | null = null;
  private laserRaf = 0;

  private ruler: Ruler | null = null;
  /** Remembered so the ruler comes back at the angle it was last left at. */
  private rulerAngle = 0;
  /** Where the finger moving the ruler was last seen. */
  private rulerDrag: { x: number; y: number } | null = null;
  /** The Hand tool is dragging the view: where the pointer was last. */
  private handPan: { x: number; y: number } | null = null;
  /** The edge the current stroke runs along, or 0 for a freehand stroke. */
  private rulerEdge: 1 | -1 | 0 = 0;
  /** Whether the current two-finger gesture is handling the ruler; null until decided. */
  private gestureOnRuler: boolean | null = null;

  private assets = new Map<string, CanvasImageSource>();
  private assetUse = new Map<string, number>();
  private useClock = 0;
  private assetsPending = new Set<string>();
  private assetLoader: ((id: string) => Promise<Blob | null>) | null = null;

  private width = 0;
  private height = 0;
  private originX = 0;
  private originY = 0;

  private raf = 0;
  private sceneDirty = true;
  private liveDirty = true;

  private vx = 0;
  private vy = 0;
  private lastGestureT = 0;
  private inertiaRaf = 0;
  private animRaf = 0;

  private mousePan: { id: number; x: number; y: number } | null = null;
  private spaceHeld = false;
  /** Modifier keys, as the last pointer or key event had them. */
  private keys = { shift: false, alt: false, ctrl: false };
  /** The group stepped into with a double tap: its members are picked one at a time. */
  private enteredGroup: string | null = null;
  /** Snapping guides showing while something moves. */
  private guides: Guide[] = [];
  /** Whether moving and stretching snap to other things. */
  private snapping = true;
  /** What kind of pointer the current touch is. */
  private downKind: PointerKind = 'touch';
  /** The rectangle a mouse is dragging out to select, in world units. */
  private marquee: { x0: number; y0: number; x1: number; y1: number; add: boolean } | null = null;
  /** Where another device changed this note: outlined over it, never part of it. */
  private marks: ChangeOutlines | null = null;
  /** A guest who may only look: nothing on the board can be changed from here. */
  private viewOnly = false;
  /** What a mouse resting on the page with Select in hand is over. */
  private hoverId: string | null = null;
  /** The cursor last set on the page. */
  private cursorCss = '';
  /** Where the mouse is over the page, in screen px; null when it is elsewhere. */
  private lastMouse: { x: number; y: number } | null = null;
  /** When the right mouse button last went down: the context menu that follows is ours. */
  private rightDownAt = 0;
  /** An empty spot clicked with Select: a second click there starts a text box. */
  private lastEmptyClick = { x: 0, y: 0, t: 0 };
  /** Whether the context menu is about the selection or the paper. */
  private menuOnObject = false;
  /** The look kept by "copy style". */
  private copiedStyle: StylePatch | null = null;

  private state: EngineState = {
    canUndo: false,
    canRedo: false,
    zoom: 1,
    isEmpty: true,
    selection: null,
    page: null,
    zoomBox: false,
    ruler: false,
    typing: null,
    frames: 0,
  };
  private listeners = new Set<() => void>();
  private persistListeners = new Set<(kind: PersistKind) => void>();
  private requestListeners = new Set<(req: EngineRequest) => void>();

  private touchListeners = new Set<(r: TouchReport) => void>();
  /** On a live board: what this device is drawing right now, and where it points. */
  private drawingListeners = new Set<(el: SceneElement | null) => void>();
  private pointerListeners = new Set<(at: { x: number; y: number } | null) => void>();
  private lastDrawing: SceneElement | null = null;
  /** Other people on a live board. */
  private others: OtherPerson[] = [];
  private lastTouch = { x: 0, y: 0, t: 0 };
  private debugListener: ((d: DebugInfo) => void) | null = null;
  private downIds = new Set<number>();
  private sampleTimes: number[] = [];
  private lastEvent = '–';

  constructor(readonly host: HTMLElement) {
    this.sceneCanvas = document.createElement('canvas');
    this.liveCanvas = document.createElement('canvas');
    for (const c of [this.sceneCanvas, this.liveCanvas]) {
      c.style.position = 'absolute';
      c.style.inset = '0';
      c.style.display = 'block';
      c.style.pointerEvents = 'none';
      host.appendChild(c);
    }
    this.renderer = new Renderer(this.sceneCanvas, this.liveCanvas);

    this.arbiter = new Arbiter({
      strokeStart: (p) => {
        this.boxStroke = this.boxIds.has(p.id);
        this.boxInkRight = -Infinity;
        // In pen mode a finger never inks: it handles the selection, as the lasso does.
        if (p.kind === 'touch' && this.arbiter.config.penOnly && !this.heldTool) {
          this.heldTool = this.tool;
          this.tool = { type: 'lasso' };
          this.fingerHeld = true;
        }
        this.strokeStart(p);
      },
      strokeMove: (p) => {
        if (this.pasteArmed && this.arbiter.strokeTravel > PRESS_SLOP) this.closePasteMenu();
        this.strokeMove(p);
      },
      strokeEnd: (p) => {
        // A quick tap with the pen on the "Add page" place adds a page instead of a dot.
        if (this.tappedGhost(p)) {
          this.strokeCancel('system');
          this.releaseFinger();
          this.addPage();
          return;
        }
        if (this.pasteArmed) {
          // Held still and lifted: that was a request for the menu, not a dot.
          this.pasteArmed = false;
          this.strokeCancel('held');
        } else {
          this.strokeEnd(p);
        }
        this.releaseFinger();
        if (this.boxStroke) {
          this.boxStroke = false;
          this.boxAfterStroke();
        }
      },
      strokeCancel: (reason) => {
        // Lifted after holding still: the dot goes and the Paste menu stays.
        if (this.pasteArmed && reason === 'held') this.pasteArmed = false;
        else if (this.pasteArmed) this.closePasteMenu();
        this.strokeCancel(reason);
        this.releaseFinger();
      },
      gestureStart: () => this.gestureStart(),
      gestureChange: (g) => this.gestureChange(g),
      gestureEnd: (t) => this.gestureEnd(t),
      tap: (n, x, y) => this.tap(n, x, y),
      swipe: (n, dir, cx, cy) => this.swipe(n, dir, cx, cy),
    });

    // A finger on the selection, or on one of its handles, takes hold of it in pen mode.
    this.arbiter.config.fingerGrab = (x, y) => this.fingerGrab(x, y);

    host.addEventListener('pointerdown', this.onPointerDown);
    host.addEventListener('pointermove', this.onPointerMove);
    host.addEventListener('pointerup', this.onPointerUp);
    host.addEventListener('pointercancel', this.onPointerCancel);
    host.addEventListener('pointerleave', this.onPointerLeave);
    host.addEventListener('wheel', this.onWheel, { passive: false });
    host.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);

    // Text measured before the typeface arrives is the wrong width; redraw once it is in.
    // The typed fonts are asked for straight away, so they are ready before anyone types.
    const fonts = document.fonts;
    if (fonts) {
      fonts.addEventListener('loadingdone', this.onFontsLoaded);
      void Promise.all(Object.values(TEXT_FONTS).map((f) => fonts.load(`400 16px ${f.family}`).catch(() => []))).then(
        this.onFontsLoaded,
      );
    }

    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(host);
    this.measure();
  }

  private onFontsLoaded = (): void => {
    forgetMeasurements();
    this.sceneDirty = true;
    if (this.editing) this.layoutEditor();
    this.requestFrame();
  };

  destroy(): void {
    this.commitEditing();
    document.fonts?.removeEventListener('loadingdone', this.onFontsLoaded);
    clearTimeout(this.holdTimer);
    clearTimeout(this.pressTimer);
    cancelAnimationFrame(this.raf);
    cancelAnimationFrame(this.inertiaRaf);
    cancelAnimationFrame(this.animRaf);
    cancelAnimationFrame(this.laserRaf);
    cancelAnimationFrame(this.tweenRaf);
    clearTimeout(this.wordTimer);
    clearTimeout(this.twoTapTimer);
    clearTimeout(this.settleTimer);
    this.clearFingerHold();
    this.resizeObserver.disconnect();
    const host = this.host;
    host.removeEventListener('pointerdown', this.onPointerDown);
    host.removeEventListener('pointermove', this.onPointerMove);
    host.removeEventListener('pointerup', this.onPointerUp);
    host.removeEventListener('pointercancel', this.onPointerCancel);
    host.removeEventListener('pointerleave', this.onPointerLeave);
    clearTimeout(this.hoverTimer);
    host.removeEventListener('wheel', this.onWheel);
    host.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.sceneCanvas.remove();
    this.liveCanvas.remove();
    this.listeners.clear();
    this.persistListeners.clear();
    this.touchListeners.clear();
    this.requestListeners.clear();
  }

  // ── Public API ────────────────────────────────────────────────────────────

  load(elements: SceneElement[], camera?: Camera, paper?: Paper): void {
    this.finishTweens();
    this.closeWords();
    this.scene.elements = elements.slice();
    this.history.clear();
    this.selection = [];
    this.frame = null;
    if (camera) this.camera = { ...camera };
    if (paper) this.paper = paper;
    this.pageCountCache = null;
    // A new note in pages opens on page 1, fitted across the screen.
    const untouched = !camera || (camera.x === 0 && camera.y === 0 && camera.zoom === 1);
    this.fitPageOnOpen = !!this.pages() && elements.length === 0 && untouched;
    this.placeOnOpen = !!this.pages();
    this.applyPageFit();
    if (this.pages() && this.hasOffPageWriting()) queueMicrotask(() => this.request('pages-outside'));
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  snapshot(): { elements: SceneElement[]; camera: Camera; paper: Paper } {
    // A stroke still easing into place is saved as it will end up.
    const elements = this.tweens.size
      ? this.scene.elements.map((el) => this.tweens.get(el.id)?.to ?? el)
      : this.scene.elements;
    return { elements, camera: { ...this.camera }, paper: this.paper };
  }

  getState = (): EngineState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** What is being drawn on this device, every frame while it is (null once it is done). */
  onDrawing(fn: (el: SceneElement | null) => void): () => void {
    this.drawingListeners.add(fn);
    return () => this.drawingListeners.delete(fn);
  }

  /** Where the pointer is over the board, in world units (null once it leaves). */
  onPointer(fn: (at: { x: number; y: number } | null) => void): () => void {
    this.pointerListeners.add(fn);
    return () => this.pointerListeners.delete(fn);
  }

  /** Other people on a live board: their ink in progress and their pointers. */
  setOthers(others: OtherPerson[]): void {
    this.others = others;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** Move the view to centre on a point, keeping the zoom: following someone. */
  lookAt(x: number, y: number): void {
    const zoom = this.camera.zoom;
    const target = { x: x - this.width / 2 / zoom, y: y - this.height / 2 / zoom, zoom };
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
  }

  /** Called whenever something worth saving changed. */
  onPersist(fn: (kind: PersistKind) => void): () => void {
    this.persistListeners.add(fn);
    return () => this.persistListeners.delete(fn);
  }

  onRequest(fn: (req: EngineRequest) => void): () => void {
    this.requestListeners.add(fn);
    return () => this.requestListeners.delete(fn);
  }

  /** Follow the drawing touch: where it is and how fast it is moving. */
  onTouch(fn: (r: TouchReport) => void): () => void {
    this.touchListeners.add(fn);
    return () => this.touchListeners.delete(fn);
  }

  private report(r: TouchReport): void {
    for (const fn of this.touchListeners) fn(r);
  }

  /** How an active pen behaves: pen mode, its side button and its eraser. */
  setStylus(config: StylusConfig): void {
    // A pen seen here a moment ago counts, even if the settings have not caught up yet.
    const penSeen = config.penSeen || this.stylus.penSeen;
    this.stylus = { ...config, penSeen };
    this.arbiter.config.penOnly = penOnlyFor(config.fingers, config.auto, penSeen);
  }

  /**
   * A pen is here: from now on only it draws, unless fingers were chosen to draw. Done
   * at once, in the same event, so the very next finger already moves the page.
   */
  private notePen(): void {
    if (this.stylus.penSeen) return;
    this.stylus = { ...this.stylus, penSeen: true };
    this.arbiter.config.penOnly = penOnlyFor(this.stylus.fingers, this.stylus.auto, true);
    this.request('pen-detected');
  }

  setGestures(config: GestureConfig): void {
    this.gestures = config;
  }

  /** The look of a text box opened by the three-finger swipe up. */
  setTextDefaults(defaults: TextDefaults): void {
    this.textDefaults = defaults;
  }

  /** Write as letters: on or off, and which language and handwriting style. */
  setLetters(config: LettersConfig): void {
    const was = this.letters;
    this.letters = config;
    if (was.on !== config.on) {
      this.finishTweens();
      this.closeWords();
    }
  }

  /** Neat writing: how firmly each stroke and word is tidied as it is written. */
  setNeat(level: NeatLevel): void {
    if (level === this.neat) return;
    this.finishTweens();
    this.closeWords();
    this.neat = level;
  }

  /** How large a contact patch (px) is taken for a resting palm; 0 turns the check off. */
  setPalmContact(px: number): void {
    this.arbiter.config.palmContact = px;
  }

  onDebug(fn: ((d: DebugInfo) => void) | null): void {
    this.debugListener = fn;
  }

  /** Where image elements get their pictures from when they are not in memory yet. */
  setAssetLoader(loader: (id: string) => Promise<Blob | null>): void {
    this.assetLoader = loader;
  }

  /** A picture that is already decoded, without starting a load for one that is not. */
  loadedImage = (assetId: string): CanvasImageSource | null => this.assets.get(assetId) ?? null;

  /** The elements inside the selection frame, in drawing order. */
  /** What is selected, with what it carries: a frame's contents, a table's handwriting. */
  selectedElements(): SceneElement[] {
    return this.withContents(this.selected());
  }

  /** Some things with what goes along with them: what lies in frames, handwriting in tables. */
  private withContents(els: SceneElement[]): SceneElement[] {
    const frames = els.filter(isFrame);
    if (frames.length === 0) return this.withTableInk(els);
    const ids = new Set(els.map((el) => el.id));
    const all = this.scene.elements.filter(isFrame);
    const extra = this.scene.elements.filter(
      (el) => !ids.has(el.id) && frames.some((f) => frameOf(el, all)?.id === f.id),
    );
    // Kept in the stacking order, so undo and copies keep it too.
    const want = new Set([...ids, ...extra.map((el) => el.id)]);
    return this.withTableInk(this.scene.elements.filter((el) => want.has(el.id)));
  }

  /** Finish any typing in progress so the document is complete, e.g. before the note closes. */
  settle(): void {
    this.commitEditing();
  }

  /** Lay the ruler on the screen, or take it away. */
  toggleRuler(): void {
    if (this.ruler) {
      this.rulerAngle = this.ruler.angle;
      this.ruler = null;
    } else {
      this.ruler = { x: this.width / 2, y: this.height * 0.42, angle: this.rulerAngle };
    }
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  /**
   * Add the pages of a document as locked pictures, one under the other, below whatever
   * is already on the note. The pictures themselves are read from storage as they come
   * into view.
   */
  insertPages(pages: { assetId: string; width: number; height: number }[]): void {
    if (pages.length === 0) return;
    this.commitEditing();
    const existing = unionBounds(this.scene.elements);
    const setup = this.pages();
    if (setup) {
      // On pages, each page of the document is laid on a page of its own, fitted to it.
      const start = existing ? this.pageTotal(setup) : 0;
      const placed: ImageElement[] = layoutPages(pages, 0, 0).map((el, k) => {
        const r = pageRect(setup, start + k);
        const k2 = Math.min((r.maxX - r.minX) / el.w, (r.maxY - r.minY) / el.h);
        return { ...el, w: el.w * k2, h: el.h * k2, cx: (r.minX + r.maxX) / 2, cy: (r.minY + r.maxY) / 2 };
      });
      this.lastEvent = 'pages';
      this.select([]);
      this.setMinPages(start + pages.length);
      this.commit(placed.map((el) => this.scene.add(el)));
      this.goToPage(start);
      return;
    }
    const viewW = this.width / this.camera.zoom;
    const cx = existing ? (existing.minX + existing.maxX) / 2 : this.camera.x + viewW / 2;
    const top = existing ? existing.maxY + PAGE_GAP * 2 : this.camera.y + 24 / this.camera.zoom;
    const added = layoutPages(pages, cx, top);
    this.lastEvent = 'pages';
    this.select([]);
    this.commit(added.map((el) => this.scene.add(el)));
    this.animateTo(fitBounds(boundsOf(added[0]), this.width, this.height, 16, 1.5));
  }

  /** Choose what the next touch does. Takes effect from the next stroke. */
  setTool(tool: ToolConfig): void {
    if (this.viewOnly && tool.type !== 'hand' && tool.type !== 'laser') return;
    if (tool.type !== 'pen') this.closeWords();
    this.tool = tool;
    // A selection only makes sense while the lasso is in hand.
    if (tool.type !== 'lasso' && this.selection.length > 0) this.select([]);
    if (this.lastMouse) this.mouseHover(this.lastMouse.x, this.lastMouse.y);
    else this.refreshCursor();
  }

  setPaper(paper: Paper): void {
    if (this.viewOnly) return;
    const before = this.paper;
    const was = activePages(before);
    const now = activePages(paper);
    if (was && now && this.layoutChanged(was, now)) {
      this.relayoutPages(before, paper);
      return;
    }
    this.paper = paper;
    this.pageCountCache = null;
    this.syncState();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.persist('meta');
    if (this.editing) this.layoutEditor();
  }

  undo(): void {
    if (this.busy() || this.viewOnly) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.undo(this.scene, this.restorePaper)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  redo(): void {
    if (this.busy() || this.viewOnly) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.redo(this.scene, this.restorePaper)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  /** Bring all content into view, or return to the origin if the note is empty. */
  /** Zoom in (factor > 1) or out about the middle of the view, as the zoom buttons do. */
  zoomBy(factor: number): void {
    const next = zoomAt(
      this.camera,
      this.midX(),
      this.insets.top + (this.height - this.insets.top - this.insets.bottom) / 2,
      factor,
    );
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, next) : next, 180);
  }

  /** Zoom to a level (1 is 100%) about the middle of the view. */
  zoomTo(zoom: number): void {
    this.zoomBy(zoom / this.camera.zoom);
  }

  /** Fit what is selected on screen (everything, when nothing is). */
  fitSelection(): void {
    const b = unionBounds(this.selected());
    if (!b) return this.fitContent();
    const target = fitBounds(b, this.width, this.height);
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
  }

  /**
   * Only look: the board can be moved about, zoomed and pointed at with the laser, but
   * nothing on it can be changed from this device.
   */
  setViewOnly(on: boolean): void {
    this.viewOnly = on;
    if (!on) return;
    this.commitEditing();
    this.select([]);
    if (this.tool.type !== 'hand' && this.tool.type !== 'laser') this.tool = { type: 'hand' };
    this.refreshCursor();
  }

  /** A picture arrived from another device: draw again, so it shows where it was missing. */
  assetArrived(): void {
    this.sceneDirty = true;
    this.requestFrame();
  }

  /**
   * A change made on another device in a live session: applied as it came, outside this
   * device's undo, then drawn and saved like any other change.
   */
  applyRemote(c: Change): void {
    const next = applyChange(this.scene.elements, c);
    const els = this.scene.elements;
    els.length = 0;
    for (const el of next) els.push(el);
    if (c.paper) {
      this.paper = c.paper;
      this.request('paper');
    }
    const gone = new Set(c.removes);
    if (this.selection.some((id) => gone.has(id))) this.select(this.selection.filter((id) => !gone.has(id)));
    else if (this.selection.length) this.refreshFrame();
    this.afterDocChange();
    if (c.paper) this.persist('meta');
  }

  /** Outline where another device changed the note (or stop, with null). */
  setMarks(marks: { changed: Bounds[]; removed: Bounds[] } | null): void {
    this.marks = marks && (marks.changed.length || marks.removed.length) ? { ...marks, current: -1 } : null;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** How many changes are outlined. */
  markCount(): number {
    return this.marks ? this.marks.changed.length + this.marks.removed.length : 0;
  }

  /** Fly to one outlined change (changed areas first, then removed ones) and light it up. */
  goToMark(i: number): void {
    const m = this.marks;
    if (!m) return;
    const all = [...m.changed, ...m.removed];
    const b = all[i];
    if (!b) return;
    this.marks = { ...m, current: i };
    const pad = Math.max(40, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.2);
    const target = fitBounds(
      { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad },
      this.width,
      this.height,
      24,
      1.5,
    );
    const setup = this.pages();
    this.animateTo(setup ? this.pagesView(setup, target) : target);
    this.liveDirty = true;
    this.requestFrame();
  }

  fitContent(): void {
    // On pages, fit the width of the page in view.
    const setup = this.pages();
    if (setup) {
      this.animateTo(this.pageCamera(setup, this.pageInView()?.index ?? 0));
      return;
    }
    const b = unionBounds(this.scene.elements);
    const target = b ? fitBounds(b, this.width, this.height) : { x: 0, y: 0, zoom: 1 };
    this.animateTo(target);
  }

  /** Put a picture in the middle of the view and select it, ready to move or resize. */
  insertImage(
    assetId: string,
    picture: CanvasImageSource,
    width: number,
    height: number,
    at?: { x: number; y: number },
  ): void {
    this.commitEditing();
    this.assets.set(assetId, picture);
    const viewW = this.width / this.camera.zoom;
    const viewH = this.height / this.camera.zoom;
    const k = Math.min(1, (viewW * 0.7) / width, (viewH * 0.6) / height);
    // Pasted at a spot: its top-left there, kept inside the view where it can be.
    const corner = at ? screenToWorld(this.camera, at.x, at.y) : null;
    const left = corner ? Math.max(this.camera.x, Math.min(corner.x, this.camera.x + viewW - width * k)) : 0;
    const top = corner ? Math.max(this.camera.y, Math.min(corner.y, this.camera.y + viewH - height * k)) : 0;
    const el: ImageElement = {
      id: newId(),
      type: 'image',
      assetId,
      cx: corner ? left + (width * k) / 2 : this.camera.x + viewW / 2,
      cy: corner ? top + (height * k) / 2 : this.camera.y + viewH / 2,
      w: width * k,
      h: height * k,
      rotation: 0,
    };
    this.history.commit([this.scene.add(this.fitOnPage([el])[0])]);
    this.afterDocChange();
    this.select([el.id]);
    this.request('created');
  }

  // ── Selection actions ─────────────────────────────────────────────────────

  clearSelection(): void {
    this.select([]);
  }

  deleteSelection(): void {
    const patches: Patch[] = [];
    for (const el of this.withContents(this.selected())) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    this.select([]);
    this.commit(patches);
  }

  duplicateSelection(): void {
    const offset = 24 / this.camera.zoom;
    const { copies, ids } = cloneElements(this.withContents(this.selected()), offset, offset);
    const patches = this.fitOnPage(copies).map((copy) => this.scene.add(copy));
    this.commit(patches);
    this.select(this.selection.map((id) => ids.get(id)).filter((id): id is string => !!id));
  }

  /** Everything that is not locked (handwriting in tables comes with its table). */
  selectAll(): void {
    this.commitEditing();
    this.select(
      this.scene.elements.filter((el) => !el.locked && !(el.type === 'stroke' && el.anchor)).map((el) => el.id),
    );
    if (this.selection.length > 0) this.request('use-lasso');
  }

  /** Move the selection by a few screen pixels, as the arrow keys do. */
  nudgeSelection(dx: number, dy: number): void {
    const els = this.withContents(this.selected());
    if (els.length === 0 || this.state.selection?.locked) return;
    const move = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: dx / this.camera.zoom, dy: dy / this.camera.zoom };
    const moved = this.fitOnPage(els.map((el) => transformElement(el, move)));
    const patches: Patch[] = [];
    els.forEach((el, i) => {
      const p = this.scene.replace(el, moved[i]);
      if (p) patches.push(p);
    });
    this.commit(patches);
    this.refreshFrame();
  }

  /** Start typing in the one selected text box, note or table. */
  editSelected(): void {
    if (this.selection.length !== 1) return;
    const el = this.scene.byId(this.selection[0]);
    if (!el || el.locked) return;
    if (el.type === 'text' || el.type === 'sticky') this.startEditing(el, false);
    else if (el.type === 'table') {
      const cell: [number, number] =
        this.activeCell?.id === el.id ? [this.activeCell.row, this.activeCell.col] : [0, 0];
      this.startEditing(el, false, cell);
    }
  }

  // ── Frames ───────────────────────────────────────────────────────────────

  private hasFrameSelected(): boolean {
    return this.selection.some((id) => this.scene.byId(id)?.type === 'frame');
  }

  /** The frames on this note, in order, with their names and areas. */
  frames(): { id: string; name: string; rect: Bounds }[] {
    return this.scene.elements.filter(isFrame).map((f) => ({ id: f.id, name: f.name, rect: frameRect(f) }));
  }

  /** What is in a frame, to draw its picture in the list. */
  frameElements(id: string): SceneElement[] {
    const f = this.scene.byId(id);
    if (!f || f.type !== 'frame') return [];
    return [f, ...membersOf(f, this.scene.elements)];
  }

  /** Fly to a frame, fitting it on screen, and pick it. */
  goToFrame(id: string): void {
    const f = this.scene.byId(id);
    if (!f || f.type !== 'frame') return;
    const r = frameRect(f);
    const pad = Math.max(r.maxX - r.minX, r.maxY - r.minY) * 0.06;
    this.animateTo(
      fitBounds(
        { minX: r.minX - pad, minY: r.minY - pad, maxX: r.maxX + pad, maxY: r.maxY + pad },
        this.width,
        this.height,
      ),
    );
    this.select([id]);
    this.request('use-lasso');
  }

  /** The frame nearest the middle of the view, if any. */
  private frameInView(): number {
    const frames = this.frames();
    const mid = screenToWorld(this.camera, this.width / 2, this.height / 2);
    let best = -1;
    let bestD = Infinity;
    frames.forEach((f, i) => {
      const d = Math.hypot((f.rect.minX + f.rect.maxX) / 2 - mid.x, (f.rect.minY + f.rect.maxY) / 2 - mid.y);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  }

  /** On to the next frame, or back to the one before. */
  stepFrame(dir: 1 | -1): boolean {
    const frames = this.frames();
    if (frames.length === 0) return false;
    const at = this.frameInView();
    const next = Math.max(0, Math.min(frames.length - 1, at + dir));
    this.goToFrame(frames[next].id);
    return true;
  }

  /** Move a frame up or down the list (the list follows the order frames lie in). */
  moveFrame(id: string, dir: 1 | -1): void {
    const frames = this.scene.elements.filter(isFrame);
    const i = frames.findIndex((f) => f.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= frames.length) return;
    const a = frames[i];
    const b = frames[j];
    const ia = this.scene.elements.indexOf(a);
    const ib = this.scene.elements.indexOf(b);
    // Swap the two frames' places in the stack.
    const patches: Patch[] = [];
    const first = ia < ib ? a : b;
    const second = ia < ib ? b : a;
    const lo = Math.min(ia, ib);
    const hi = Math.max(ia, ib);
    const r2 = this.scene.remove(second);
    const r1 = this.scene.remove(first);
    if (r2) patches.push(r2);
    if (r1) patches.push(r1);
    patches.push(this.scene.insert(second, lo));
    patches.push(this.scene.insert(first, hi));
    this.commit(patches);
  }

  /** Which frame's name is to be changed (after a double tap on it). */
  frameToRename(): { id: string; name: string } | null {
    const f = this.frameToName ? this.scene.byId(this.frameToName) : null;
    return f && f.type === 'frame' ? { id: f.id, name: f.name } : null;
  }

  renameFrame(id: string, name: string): void {
    const f = this.scene.byId(id);
    const clean = name.trim();
    if (!f || f.type !== 'frame' || !clean || clean === f.name) return;
    const p = this.scene.replace(f, { ...f, name: clean });
    if (p) this.commit([p]);
    this.refreshFrame();
  }

  /** Take the selected frames away and leave what was in them where it is. */
  removeFramesKeepContents(): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      if (el.type !== 'frame') continue;
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    this.select([]);
    this.commit(patches);
  }

  /** Turn snapping to other things on or off. */
  setSnapping(on: boolean): void {
    this.snapping = on;
  }

  /** What things other than these can snap to: the edges and middles of what is in view, and the pages. */
  private snapTargetsBesides(moving: readonly SceneElement[]): SnapTargets {
    const skip = new Set(moving.map((el) => el.id));
    const view = {
      minX: this.camera.x,
      minY: this.camera.y,
      maxX: this.camera.x + this.width / this.camera.zoom,
      maxY: this.camera.y + this.height / this.camera.zoom,
    };
    const others: Bounds[] = [];
    for (const el of this.scene.elements) {
      if (skip.has(el.id) || (el.type === 'stroke' && el.anchor)) continue;
      if (!intersects(boundsOf(el), view)) continue;
      const b = tightBounds([el]);
      if (b) others.push(b);
    }
    const extra: SnapTargets = { xs: [], ys: [] };
    const setup = this.pages();
    if (setup) {
      for (const r of this.pageRects()) {
        if (!intersects(r, view)) continue;
        const inner = {
          minX: r.minX + PAGE_INSET,
          minY: r.minY + PAGE_INSET,
          maxX: r.maxX - PAGE_INSET,
          maxY: r.maxY - PAGE_INSET,
        };
        for (const x of [inner.minX, (r.minX + r.maxX) / 2, inner.maxX])
          extra.xs.push({ at: x, lo: r.minY, hi: r.maxY });
        for (const y of [inner.minY, (r.minY + r.maxY) / 2, inner.maxY])
          extra.ys.push({ at: y, lo: r.minX, hi: r.maxX });
      }
    }
    return snapTargets(others, extra);
  }

  /** The selection in the units that move together: each group once, each loose thing alone. */
  private selectedUnits(): SceneElement[][] {
    return unitsOf(this.selected().filter((el) => !(el.type === 'stroke' && el.anchor)));
  }

  /** Move each unit by its own amount, as one undo step (handwriting in tables comes along). */
  private moveUnits(units: SceneElement[][], moves: Move[]): void {
    const patches: Patch[] = [];
    units.forEach((unit, i) => {
      const m = moves[i];
      if (!m || (Math.abs(m.dx) < 1e-6 && Math.abs(m.dy) < 1e-6)) return;
      const sim = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: m.dx, dy: m.dy };
      for (const el of this.withTableInk(unit)) {
        const p = this.scene.replace(el, transformElement(el, sim));
        if (p) patches.push(p);
      }
    });
    if (patches.length === 0) return;
    this.commit(patches);
    this.refreshFrame();
  }

  /**
   * Line the selection up: left edges, middles, right edges, tops, middles or bottoms.
   * One thing on its own lines up with its page (on a pages note).
   */
  alignSelection(how: AlignHow): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    const boxes = units.map((u) => tightBounds(u)!);
    let within: Bounds | undefined;
    if (units.length === 1) {
      const setup = this.pages();
      if (!setup) return;
      const r = pageRect(setup, pageOf(setup, this.pageTotal(setup), boxes[0]));
      within = {
        minX: r.minX + PAGE_INSET,
        minY: r.minY + PAGE_INSET,
        maxX: r.maxX - PAGE_INSET,
        maxY: r.maxY - PAGE_INSET,
      };
    }
    this.moveUnits(units, alignMoves(boxes, how, within));
  }

  /** Space the selection out evenly, across or down (three or more). */
  distributeSelection(axis: 'x' | 'y'): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    if (units.length < 3) return;
    this.moveUnits(
      units,
      distributeMoves(
        units.map((u) => tightBounds(u)!),
        axis,
      ),
    );
  }

  /** Tidy the selection into an even grid, in reading order. */
  tidySelection(): void {
    if (this.state.selection?.locked) return;
    const units = this.selectedUnits();
    if (units.length < 2) return;
    this.moveUnits(
      units,
      tidyMoves(
        units.map((u) => tightBounds(u)!),
        16 / Math.max(0.25, Math.min(1, this.camera.zoom)),
      ),
    );
  }

  /** Mirror the selection across or down, about its middle. */
  flipSelection(axis: 'x' | 'y'): void {
    if (this.state.selection?.locked) return;
    const els = this.withContents(this.selected());
    const b = tightBounds(els);
    if (!b) return;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const patches: Patch[] = [];
    for (const el of els) {
      const p = this.scene.replace(el, flipElement(el, axis, cx, cy));
      if (p) patches.push(p);
    }
    this.commit(patches);
    this.refreshFrame();
  }

  /** Group the selection: from now on it is picked and moved as one. */
  groupSelection(): void {
    if (this.state.selection?.locked || this.selectedUnits().length < 2) return;
    const gid = newId();
    this.updateSelected((el) => (el.type === 'stroke' && el.anchor ? el : inGroup(el, gid)));
    this.lastEvent = 'group';
  }

  /** Take the selection out of its outermost groups. */
  ungroupSelection(): void {
    if (this.state.selection?.locked) return;
    this.enteredGroup = null;
    this.updateSelected((el) => outOfGroup(el));
    this.lastEvent = 'ungroup';
  }

  /** Lock the selection, or unlock it if it is locked. */
  toggleLock(): void {
    if (this.selection.length === 0) return;
    this.setSelectionLocked(!this.state.selection?.locked);
  }

  /**
   * Copy (or cut) the selection: it is kept to paste back, and the text it carries is
   * returned for the system clipboard. Null when nothing is selected.
   */
  copySelection(cut = false): string | null {
    const els = this.withContents(this.selected());
    if (els.length === 0) return null;
    const text = clipboardText(els) || copyMarker(this.selection.length);
    stashCopy(els, text.replace(/\r\n?/g, '\n'));
    if (cut && !this.state.selection?.locked) this.deleteSelection();
    return text;
  }

  /**
   * Put copied things on the page: where the mouse is (or a given screen point), else
   * just beside where they came from, or in the middle of the view if that is off screen.
   */
  pasteElements(els: readonly SceneElement[], at?: { x: number; y: number }): void {
    const b = unionBounds(els);
    if (!b) return;
    this.commitEditing();
    const mid = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    const view = {
      minX: this.camera.x,
      minY: this.camera.y,
      maxX: this.camera.x + this.width / this.camera.zoom,
      maxY: this.camera.y + this.height / this.camera.zoom,
    };
    const spot = at ?? this.lastMouse ?? (intersects(b, view) ? null : { x: this.midX(), y: this.height / 2 });
    let dx = 24 / this.camera.zoom;
    let dy = dx;
    if (spot) {
      const w = screenToWorld(this.camera, spot.x, spot.y);
      dx = w.x - mid.x;
      dy = w.y - mid.y;
    }
    const placed = this.fitOnPage(cloneElements(els, dx, dy).copies);
    this.commit(placed.map((el) => this.scene.add(el)));
    this.lastEvent = 'pasted';
    this.select(placed.filter((el) => !(el.type === 'stroke' && el.anchor)).map((el) => el.id));
    this.request('created');
  }

  bringToFront(): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      const p = this.scene.remove(el);
      if (p) patches.push(p, this.scene.add(el));
    }
    this.commit(patches);
  }

  sendToBack(): void {
    const patches: Patch[] = [];
    // Last one first, each to the very bottom, so they keep their order among themselves.
    for (const el of this.selected().reverse()) {
      const p = this.scene.remove(el);
      if (p) patches.push(p, this.scene.insert(el, 0));
    }
    this.commit(patches);
  }

  /** Move the selection one step towards the front: just above the next thing over it. */
  bringForward(): void {
    this.reorder(1);
  }

  /** Move the selection one step towards the back. */
  sendBackward(): void {
    this.reorder(-1);
  }

  private reorder(dir: 1 | -1): void {
    const els = this.withTableInk(this.selected());
    if (els.length === 0) return;
    const ids = new Set(els.map((el) => el.id));
    const order = this.scene.elements.map((el) => el.id);
    const next = stepOrder(order, ids, dir);
    if (next.every((id, i) => id === order[i])) return;
    const patches: Patch[] = [];
    const moving = this.scene.elements.filter((el) => ids.has(el.id));
    for (const el of moving) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    // Put back in order from the bottom up, each at its new place.
    const byId = new Map(moving.map((el) => [el.id, el]));
    next.forEach((id, i) => {
      const el = byId.get(id);
      if (el) patches.push(this.scene.insert(el, i));
    });
    this.commit(patches);
  }

  setSelectionLocked(locked: boolean): void {
    this.updateSelected((el) => ({ ...el, locked: locked || undefined }));
  }

  /** Recolour the selection. Notes take paper colours; everything else takes ink colours. */
  recolorSelection(color: string): void {
    this.setStyle(this.state.selection?.allSticky ? { noteColor: color } : { color });
  }

  /** Finish typing in a text box, note or table cell. */
  stopEditing(): void {
    this.commitEditing();
  }

  /** Fill the selected tables with a background (a key from table/fill.ts), as one undo step. */
  setTableFill(fill: string): void {
    this.updateSelected((el) => (el.type === 'table' ? { ...el, fill } : el));
  }

  /**
   * Restyle what is selected, as one undo step: each thing takes the parts of the patch
   * that mean something for it. Text boxes are re-measured (top-left kept), tables refit.
   */
  setStyle(patch: StylePatch): void {
    this.updateSelected((el) => {
      const next = applyStyle(el, patch);
      if (patch.mark && next.type === 'table') {
        const { key, on } = patch.mark;
        return this.fitTable({
          ...next,
          rows: next.rows.map((row) =>
            row.map((cell) => (cell.text ? { ...cell, marks: setAll(cell.text, cell.marks, key, on) } : cell)),
          ),
        });
      }
      if (next === el) return el;
      if (next.type === 'text' && el.type === 'text') return this.refitText(next, el);
      if (next.type === 'table') return this.fitTable(next);
      return next;
    });
  }

  /** Change the font, weight or size of selected text and notes. */
  setTextStyle(patch: { font?: TextFont; weight?: number; fontSize?: number }): void {
    this.setStyle(patch);
  }

  /** Keep the look of the (first) selected thing, to paste onto others. */
  copyStyle(): boolean {
    const el = this.selected().find((e) => !(e.type === 'stroke' && e.anchor));
    if (!el) return false;
    this.copiedStyle = styleFrom(el);
    return true;
  }

  /** Give the selection the look copied last. */
  pasteStyle(): boolean {
    if (!this.copiedStyle || this.selection.length === 0 || this.state.selection?.locked) return false;
    this.setStyle(this.copiedStyle);
    return true;
  }

  hasCopiedStyle(): boolean {
    return !!this.copiedStyle;
  }

  private updateSelected(change: (el: SceneElement) => SceneElement): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      const next = change(el);
      if (next === el) continue;
      const p = this.scene.replace(el, next);
      if (p) patches.push(p);
    }
    this.commit(patches);
    this.refreshFrame();
  }

  private selected(): SceneElement[] {
    const ids = new Set(this.selection);
    return this.scene.elements.filter((el) => ids.has(el.id));
  }

  private select(ids: string[]): void {
    const g = this.enteredGroup;
    if (g && !ids.some((id) => this.scene.byId(id)?.groupIds?.includes(g))) this.enteredGroup = null;
    this.selection = ids;
    this.refreshFrame();
  }

  /** What picking a thing selects: its whole outermost group, unless that group was stepped into. */
  private pickIds(hit: SceneElement): string[] {
    const id = hit.type === 'stroke' && hit.anchor ? hit.anchor.table : hit.id;
    return expandToGroups([id], this.scene.elements, this.enteredGroup);
  }

  private refreshFrame(): void {
    const els = this.selected();
    this.selection = els.map((el) => el.id);
    this.frame = frameFor(els);
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
  }

  private commit(patches: Patch[], keepTweens = false): void {
    if (patches.length === 0) return;
    if (this.viewOnly) {
      // Looking only: whatever slipped through is put straight back.
      for (let i = patches.length - 1; i >= 0; i--) {
        const p = patches[i];
        if (p.op === 'paper') this.paper = p.before;
        else this.scene.revert(p);
      }
      this.sceneDirty = true;
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    if (!keepTweens) this.finishTweens();
    this.history.commit(patches);
    this.afterDocChange();
  }

  private request(req: EngineRequest): void {
    for (const fn of this.requestListeners) fn(req);
  }

  /** A pen or finger is down, or something is being drawn, moved or typed: not a moment to save. */
  isBusy(): boolean {
    return this.busy() || this.arbiter.mode !== 'idle' || this.downIds.size > 0;
  }

  /** True while a touch is in the middle of drawing, erasing or moving something. */
  private busy(): boolean {
    return !!(this.live || this.erasing || this.transforming || this.shapeDraft || this.lasso);
  }

  // ── Layout and drawing ────────────────────────────────────────────────────

  private measure(): void {
    // Layout size, not on-screen size: the screen may be mid-way through a zoom transition.
    this.width = this.host.clientWidth;
    this.height = this.host.clientHeight;
    this.syncOrigin();
    const placing = this.fitPageOnOpen || this.placeOnOpen;
    if (this.box) {
      this.box.rect = this.measureBox(this.box.el);
      this.box.renderer.resize(this.box.rect.width, this.box.rect.height, Math.min(window.devicePixelRatio || 1, 3));
      this.boxDirty = true;
    }
    this.applyPageFit();
    const setup = this.pages();
    if (setup && this.width && !placing) this.camera = this.pagesView(setup, this.camera, true);
    this.renderer.resize(this.width, this.height, Math.min(window.devicePixelRatio || 1, 3));
    this.sceneDirty = true;
    this.liveDirty = true;
    // Draw immediately: resizing a canvas clears it, and waiting a frame would flash.
    this.frameNow();
  }

  private requestFrame(): void {
    if (!this.raf) this.raf = requestAnimationFrame(this.frameNow);
  }

  private frameNow = (): void => {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    const drawnPaper = this.paper;
    const boxDue = !!this.box && (this.sceneDirty || this.liveDirty || this.boxDirty);
    const env = {
      image: (id: string) => this.imageFor(id),
      editingId: this.editing?.id ?? null,
      editingCell: this.editing?.cell ?? null,
      pageCount: activePages(drawnPaper) ? this.pageTotal(activePages(drawnPaper)!) : undefined,
      pageGhost: !!this.pages(),
      noteTitle: this.noteTitle,
      frameChrome: true,
    };
    if (this.sceneDirty) {
      // Pictures drawn in this pass are stamped with it, so they are never the ones let go.
      this.useClock++;
      this.renderer.drawScene(this.camera, this.scene.elements, drawnPaper, env);
      this.renderer.setSceneOffset(null, this.camera);
      this.viewBase = this.camera;
      this.lastPaintT = performance.now();
      this.sceneDirty = false;
      this.viewMoved = true;
    }
    if (this.viewMoved) {
      // The painted scene follows the view; the paper shows at the edges until a repaint.
      if (this.viewBase && this.viewBase !== this.camera) this.renderer.setSceneOffset(this.viewBase, this.camera);
      const bg = this.renderer.paperBackground(this.camera, drawnPaper);
      const hs = this.host.style;
      hs.backgroundColor = backdropColor(drawnPaper, isDarkColor(drawnPaper.color));
      hs.backgroundImage = bg.image;
      hs.backgroundSize = bg.size;
      hs.backgroundPosition = bg.position;
      this.viewMoved = false;
    }
    if (this.liveDirty) {
      const locked = this.state.selection?.locked ?? false;
      if (this.drawingListeners.size) {
        const drawing = this.snapped ?? this.frameDraft ?? this.shapeDraft ?? this.live;
        if (drawing || this.lastDrawing) for (const fn of this.drawingListeners) fn(drawing);
        this.lastDrawing = drawing;
      }
      this.renderer.drawLive(
        this.camera,
        {
          element: this.snapped ?? this.frameDraft ?? this.shapeDraft ?? this.live,
          cursor: this.cursor,
          lasso: this.lasso,
          frame:
            this.frame && !this.editing
              ? {
                  box: this.frame,
                  handles: !locked,
                  sides: locked ? false : this.sideHandles(),
                  rotate: !this.hasFrameSelected(),
                }
              : null,
          marquee: this.marquee,
          outline: this.hoverOutline(),
          guides: this.guides,
          laser: this.laserLayer(),
          ruler: this.ruler,
          hover: this.hover,
          zoomTarget: this.box ? this.box.target : null,
          marks: this.marks,
          others: this.others,
        },
        this.paper,
        env,
      );
      this.liveDirty = false;
    }
    if (boxDue) this.drawBox(env);
  };

  /** The decoded picture for an asset, starting a load from storage if it is not in memory. */
  private imageFor(id: string): CanvasImageSource | null {
    const have = this.assets.get(id);
    if (have) {
      this.assetUse.set(id, this.useClock);
      return have;
    }
    if (this.assetLoader && !this.assetsPending.has(id)) {
      this.assetsPending.add(id);
      void this.assetLoader(id)
        .then((blob) => (blob ? createImageBitmap(blob) : null))
        .then((bitmap) => {
          this.assetsPending.delete(id);
          if (!bitmap) return;
          this.assets.set(id, bitmap);
          this.assetUse.set(id, this.useClock);
          this.trimAssets();
          this.sceneDirty = true;
          this.requestFrame();
        })
        .catch(() => undefined);
    }
    return null;
  }

  /**
   * A long document holds far more pictures than fit in a phone's memory at once, so the
   * ones looked at longest ago are let go. They are still in storage and come back on sight.
   */
  private trimAssets(): void {
    if (!this.assetLoader) return;
    while (this.assets.size > MAX_DECODED) {
      let oldest: string | null = null;
      let age = Infinity;
      for (const id of this.assets.keys()) {
        const used = this.assetUse.get(id) ?? 0;
        if (used < age) {
          age = used;
          oldest = id;
        }
      }
      // Everything left is on screen right now: keep it all rather than reload in a loop.
      if (oldest === null || age >= this.useClock) return;
      const picture = this.assets.get(oldest);
      if (typeof ImageBitmap !== 'undefined' && picture instanceof ImageBitmap) picture.close();
      this.assets.delete(oldest);
      this.assetUse.delete(oldest);
    }
  }

  /** The laser trails with their current strength, for the live layer. */
  private laserLayer(): { points: number[]; alpha: number }[] | undefined {
    if (this.laser.length === 0) return undefined;
    const now = performance.now();
    return this.laser.map((trail) => ({
      points: trail.points,
      alpha: trail.endedAt === null ? 1 : 1 - Math.min(1, Math.max(0, now - trail.endedAt - LASER_HOLD) / LASER_FADE),
    }));
  }

  /** Keep redrawing while any finished trail is still fading, then forget it. */
  private fadeLaser = (): void => {
    const now = performance.now();
    this.laser = this.laser.filter((trail) => trail.endedAt === null || now - trail.endedAt < LASER_HOLD + LASER_FADE);
    this.liveDirty = true;
    this.requestFrame();
    this.laserRaf = this.laser.some((trail) => trail.endedAt !== null) ? requestAnimationFrame(this.fadeLaser) : 0;
  };

  /** Where ink goes for a touch at this screen point: on the ruler's edge when drawing along it. */
  private inkPoint(x: number, y: number): { x: number; y: number } {
    const at = this.ruler && this.rulerEdge ? snapToEdge(this.ruler, this.rulerEdge, x, y) : { x, y };
    return screenToWorld(this.camera, at.x, at.y);
  }

  /**
   * Move the view. The painted scene is moved along with a CSS transform, which costs
   * almost nothing; it is repainted properly once the view rests for a moment, and at
   * least every so often during a long pan, so the page stays smooth on slow devices.
   */
  private setCamera(c: Camera): void {
    this.camera = c;
    this.viewMoved = true;
    this.liveDirty = true;
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(this.settleView, VIEW_SETTLE_MS);
    if (!this.viewBase || performance.now() - this.lastPaintT > VIEW_REPAINT_MS) this.sceneDirty = true;
    this.requestFrame();
    this.syncState();
    if (this.editing) this.layoutEditor();
  }

  private settleView = (): void => {
    if (!this.viewBase || this.viewBase === this.camera) return;
    this.sceneDirty = true;
    this.requestFrame();
  };

  private syncState(): void {
    const els = this.selection.length > 0 ? this.selected() : [];
    const selection: SelectionInfo | null =
      els.length > 0
        ? {
            count: els.length,
            locked: els.some((el) => el.locked),
            allSticky: els.every((el) => el.type === 'sticky'),
            hasText: els.some((el) => el.type === 'text' || el.type === 'sticky'),
            hasTextBoxes: els.some((el) => el.type === 'text'),
            table: this.tableInfo(els),
            style: selectionStyle(els),
            units: unitsOf(els.filter((el) => !(el.type === 'stroke' && el.anchor))).length,
            grouped: els.some((el) => !!el.groupIds?.length),
            onPages: !!this.pages(),
            frame: els.length === 1 && els[0].type === 'frame' ? { id: els[0].id, name: els[0].name } : null,
          }
        : null;
    const s = this.state;
    const sameSelection =
      s.selection?.count === selection?.count &&
      s.selection?.locked === selection?.locked &&
      s.selection?.allSticky === selection?.allSticky &&
      JSON.stringify(s.selection?.table ?? null) === JSON.stringify(selection?.table ?? null) &&
      JSON.stringify(s.selection?.style ?? null) === JSON.stringify(selection?.style ?? null) &&
      s.selection?.units === selection?.units &&
      s.selection?.grouped === selection?.grouped &&
      s.selection?.frame?.name === selection?.frame?.name;
    const canUndo = this.history.canUndo;
    const canRedo = this.history.canRedo;
    const isEmpty = this.scene.elements.length === 0;
    const page = this.pageInView();
    const typing = this.typingKind();
    let frames = 0;
    for (const el of this.scene.elements) if (el.type === 'frame') frames++;
    if (
      s.page?.index === page?.index &&
      s.page?.count === page?.count &&
      s.zoomBox === !!this.box &&
      s.typing === typing &&
      s.frames === frames &&
      s.canUndo === canUndo &&
      s.canRedo === canRedo &&
      s.zoom === this.camera.zoom &&
      s.isEmpty === isEmpty &&
      s.ruler === !!this.ruler &&
      sameSelection
    ) {
      return;
    }
    this.state = {
      canUndo,
      canRedo,
      zoom: this.camera.zoom,
      isEmpty,
      selection,
      ruler: !!this.ruler,
      page,
      zoomBox: !!this.box,
      typing,
      frames,
    };
    for (const fn of this.listeners) fn();
  }

  private typingKind(): EngineState['typing'] {
    const ed = this.editing;
    if (!ed) return null;
    if (ed.cell) return 'cell';
    const el = this.scene.byId(ed.id);
    return el?.type === 'sticky' ? 'sticky' : el?.type === 'text' ? 'text' : null;
  }

  private persist(kind: PersistKind): void {
    for (const fn of this.persistListeners) fn(kind);
  }

  private afterDocChange(): void {
    this.pageCountCache = null;
    this.growPages();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
    this.persist('doc');
  }

  // ── What a single touch does ──────────────────────────────────────────────

  private strokeStart(p: PointerDown): void {
    const w = screenToWorld(this.camera, p.x, p.y);
    const tool = this.tool;
    this.downKind = p.kind;
    if (tool.type === 'hand') {
      // The Hand tool only moves the view, with any pointer.
      this.handPan = { x: p.x, y: p.y };
      this.downX = p.x;
      this.downY = p.y;
      this.lastEvent = 'hand';
      return;
    }
    this.downX = p.x;
    this.downY = p.y;
    this.rulerEdge = 0;
    this.lastTouch = { x: p.x, y: p.y, t: p.t };
    this.strokeStartT = p.t;
    // The word in progress waits for this touch: it may be the next letter.
    clearTimeout(this.wordTimer);
    this.report({ kind: 'start', x: p.x, y: p.y });

    // On pages, the desk around them is not for writing: ink, shapes, text, notes and
    // tables only start on a page. (The eraser, lasso and laser work anywhere.)
    this.offPage = false;
    const writes =
      tool.type === 'pen' ||
      tool.type === 'shape' ||
      tool.type === 'text' ||
      tool.type === 'sticky' ||
      tool.type === 'table';
    if (writes && !this.ruler && !this.onAPage(w.x, w.y)) {
      this.offPage = true;
      this.lastEvent = 'off the page';
      return;
    }

    if (this.ruler) {
      const zone = rulerZone(this.ruler, p.x, p.y);
      if (zone === 'body') {
        // A touch on the ruler moves the ruler, whatever tool is in hand.
        this.rulerDrag = { x: p.x, y: p.y };
        return;
      }
      if (zone === 'edge' && tool.type === 'pen') this.rulerEdge = rulerSide(this.ruler, p.x, p.y);
    }

    switch (tool.type) {
      case 'frame':
        // Frames are for canvas notes: on pages, the pages are the frames.
        if (this.pages()) return;
        this.frameDraft = {
          id: newId(),
          type: 'frame',
          cx: w.x,
          cy: w.y,
          w: 0,
          h: 0,
          rotation: 0,
          name: nextFrameName(this.scene.elements.filter(isFrame)),
        };
        return;

      case 'laser':
        this.laserLive = { points: [w.x, w.y], endedAt: null };
        this.laser.push(this.laserLive);
        this.liveDirty = true;
        this.requestFrame();
        return;

      case 'eraser':
        this.erasing = { patches: [], x: w.x, y: w.y };
        this.eraseAlong(w.x, w.y, w.x, w.y);
        this.moveCursor(w.x, w.y);
        return;

      case 'lasso': {
        const locked = this.state.selection?.locked ?? false;
        const mouse = p.kind === 'mouse';
        const reach = mouse ? HANDLE_REACH_FINE : HANDLE_REACH;
        let handle =
          this.frame && !locked
            ? handleAt(this.frame, this.camera, p.x, p.y, {
                sides: this.sideHandles(),
                reach,
                rotate: !this.hasFrameSelected(),
              })
            : null;
        // Inside a selected table, its column borders are handles of their own.
        if ((!handle || handle === 'move') && !locked && this.startColDrag(w.x, w.y)) return;
        // Shift-clicking with a mouse adds to the selection or takes from it.
        if (handle === 'move' && mouse && this.keys.shift) handle = null;
        if (!handle) {
          // Pressing straight on a note, picture, text box or shape picks it up, so it can
          // be dragged in the same movement. With a pen or finger, ink is left to the lasso
          // loop, which has to be able to start on top of writing; a mouse picks ink up too.
          const hit = this.topmostAt(w.x, w.y);
          if (hit && !hit.locked && (hit.type !== 'stroke' || mouse)) {
            const ids = this.pickIds(hit);
            if (mouse && this.keys.shift) {
              const had = this.selection.includes(ids[0]);
              this.select(
                had ? this.selection.filter((s) => !ids.includes(s)) : [...new Set([...this.selection, ...ids])],
              );
              if (had) return;
            } else if (!ids.every((i) => this.selection.includes(i))) {
              this.select(ids);
            }
            handle = 'move';
          }
        }
        if (handle && this.frame) {
          // Moving a frame moves what is in it; stretching it changes only the frame.
          let originals = handle === 'move' ? this.withContents(this.selected()) : this.withTableInk(this.selected());
          let added: Transforming['added'];
          if (handle === 'move' && mouse && this.keys.alt && !locked) {
            // Alt-drag: the originals stay, and copies of them are dragged away.
            const { copies, ids } = cloneElements(originals, 0, 0);
            added = copies.map((copy) => this.scene.add(copy) as Extract<Patch, { op: 'add' }>);
            this.select(this.selection.map((s) => ids.get(s)).filter((s): s is string => !!s));
            originals = copies;
          }
          this.transforming = {
            mode: handle,
            startX: w.x,
            startY: w.y,
            originals,
            current: originals.slice(),
            frame0: this.frame,
            changed: false,
            added,
            snap: this.snapping && handle !== 'rotate' ? this.snapTargetsBesides(originals) : undefined,
            bounds0: tightBounds(originals) ?? undefined,
          };
        } else if (mouse && !this.keys.alt) {
          // A mouse drags out a rectangle; Shift adds what it takes to the selection.
          this.marquee = { x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: this.keys.shift };
        } else {
          this.lasso = [w.x, w.y];
          this.lassoLength = 0;
          // Held still instead of looping: pick up what is there, or offer the menu.
          if (!mouse) this.armLongPress();
        }
        return;
      }

      case 'shape':
        this.shapeDraft = {
          ...this.makeShape(tool.kind, w.x, w.y, w.x, w.y, tool.color, tool.size, this.keys.shift),
          ...shapeLook(tool.kind, tool.style),
        };
        this.armLongPress();
        return;

      case 'text':
      case 'sticky':
      case 'table':
        // Placed on lift, so a pinch that starts here places nothing.
        return;

      case 'pen': {
        const at = this.inkPoint(p.x, p.y);
        this.builder = new StrokeBuilder(this.inkZoom());
        this.builder.add(at.x, at.y, p.t, p.pressure);
        this.live = {
          id: newId(),
          type: 'stroke',
          pen: tool.pen,
          color: tool.color,
          size: tool.size,
          points: this.builder.points,
        };
        this.holdX = p.x;
        this.holdY = p.y;
        // A line along the ruler is already straight, and resting on the edge is normal.
        if (!this.rulerEdge && !this.boxStroke) this.armLongPress();
        this.liveDirty = true;
        this.requestFrame();
      }
    }
  }

  private strokeMove(p: PointerSample): void {
    if (this.handPan) {
      const next = panBy(this.camera, p.x - this.handPan.x, p.y - this.handPan.y);
      this.handPan = { x: p.x, y: p.y };
      const setup = this.pages();
      this.setCamera(setup ? this.pagesView(setup, next) : next);
      return;
    }
    if (this.offPage) return;
    const w = screenToWorld(this.camera, p.x, p.y);
    if (p.t > this.lastTouch.t) {
      this.lastTouch = { x: p.x, y: p.y, t: p.t };
      this.report({ kind: 'move', x: p.x, y: p.y });
    }

    if (this.rulerDrag && this.ruler) {
      this.ruler = {
        ...this.ruler,
        x: this.ruler.x + p.x - this.rulerDrag.x,
        y: this.ruler.y + p.y - this.rulerDrag.y,
      };
      this.rulerDrag = { x: p.x, y: p.y };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.laserLive) {
      this.laserLive.points.push(w.x, w.y);
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.erasing) {
      this.eraseAlong(this.erasing.x, this.erasing.y, w.x, w.y);
      this.erasing.x = w.x;
      this.erasing.y = w.y;
      this.moveCursor(w.x, w.y);
      return;
    }

    if (this.transforming) {
      this.transformTo(w.x, w.y);
      return;
    }

    if (this.colDrag) {
      this.dragCol(w.x, w.y);
      return;
    }

    if (this.marquee) {
      this.marquee.x1 = w.x;
      this.marquee.y1 = w.y;
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.lasso) {
      const n = this.lasso.length;
      const step = Math.hypot(w.x - this.lasso[n - 2], w.y - this.lasso[n - 1]) * this.camera.zoom;
      if (step < 2) return;
      this.lassoLength += step;
      this.lasso.push(w.x, w.y);
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.frameDraft) {
      const start = screenToWorld(this.camera, this.downX, this.downY);
      let ex = w.x;
      let ey = w.y;
      if (this.keys.shift) {
        const side = Math.max(Math.abs(ex - start.x), Math.abs(ey - start.y));
        ex = start.x + Math.sign(ex - start.x || 1) * side;
        ey = start.y + Math.sign(ey - start.y || 1) * side;
      }
      this.frameDraft = {
        ...this.frameDraft,
        cx: (start.x + ex) / 2,
        cy: (start.y + ey) / 2,
        w: Math.abs(ex - start.x),
        h: Math.abs(ey - start.y),
      };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (this.shapeDraft && this.tool.type === 'shape') {
      const start = screenToWorld(this.camera, this.downX, this.downY);
      const t = this.tool;
      this.shapeDraft = {
        ...this.makeShape(t.kind, start.x, start.y, w.x, w.y, t.color, t.size, this.keys.shift),
        ...shapeLook(t.kind, t.style),
        id: this.shapeDraft.id,
      };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }

    if (!this.builder) return;

    if (this.snapped) {
      // Moving away again means the snap was not wanted: carry on freehand.
      if (Math.hypot(p.x - this.holdX, p.y - this.holdY) < UNSNAP_RADIUS) return;
      this.snapped = null;
    }
    const at = this.inkPoint(p.x, p.y);
    if (this.builder.add(at.x, at.y, p.t, p.pressure)) {
      this.liveDirty = true;
      this.requestFrame();
    }
    if (!this.rulerEdge && Math.hypot(p.x - this.holdX, p.y - this.holdY) > HOLD_RADIUS) {
      this.holdX = p.x;
      this.holdY = p.y;
      clearTimeout(this.holdTimer);
      this.holdTimer = setTimeout(this.onHold, HOLD_MS);
    }
  }

  private strokeEnd(p: PointerSample): void {
    this.clearTimers();
    if (this.handPan) {
      this.handPan = null;
      const setup = this.pages();
      const dx = p.x - this.downX;
      if (setup && flowOf(setup) === 'flip' && this.atFit(setup, this.camera.zoom) && Math.abs(dx) > 60) {
        // Flipping at the fit: a sideways drag turns the page.
        this.turnBy(dx < 0 ? 1 : -1);
      } else if (setup) {
        this.settleOnPages();
      }
      this.persist('camera');
      return;
    }
    this.report({ kind: 'end' });
    if (this.offPage) {
      this.offPage = false;
      return;
    }
    const w = screenToWorld(this.camera, p.x, p.y);

    if (this.rulerDrag) {
      this.rulerDrag = null;
      this.lastEvent = 'ruler';
      return;
    }

    if (this.laserLive) {
      this.laserLive.endedAt = performance.now();
      this.laserLive = null;
      this.lastEvent = 'laser';
      if (!this.laserRaf) this.laserRaf = requestAnimationFrame(this.fadeLaser);
      return;
    }

    if (this.erasing) {
      this.strokeMove(p);
      this.finishErase(true);
      return;
    }

    if (this.colDrag) {
      this.dragCol(w.x, w.y);
      const d = this.colDrag;
      this.colDrag = null;
      this.lastEvent = 'column width';
      if (d.current !== d.original) this.commit(this.tablePatches(d.original, d.current, d.inkBefore));
      return;
    }

    if (this.transforming) {
      this.transformTo(w.x, w.y);
      const t = this.transforming;
      this.transforming = null;
      this.guides = [];
      this.lastEvent = t.mode;
      if (t.mode === 'move' && Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        // It never really went anywhere: a tap, not a drag. Put it back exactly and treat
        // it as a tap, so tapping twice still opens a note for typing.
        if (t.added) t.current.forEach((el) => this.scene.remove(el));
        else t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
        this.frame = t.frame0;
        this.sceneDirty = true;
        this.liveDirty = true;
        this.tapSelect(w.x, w.y, p.t);
        this.requestFrame();
        return;
      }
      if (t.changed || t.added) {
        const finals = this.fitOnPage(t.current);
        finals.forEach((el, i) => {
          if (el !== t.current[i]) this.scene.replace(t.current[i], el);
        });
        if (finals.some((el, i) => el !== t.current[i])) this.refreshFrame();
        if (t.added) this.commit(t.added.map((add, i): Patch => ({ ...add, el: finals[i] })));
        else this.commit(t.originals.map((before, i): Patch => ({ op: 'update', before, after: finals[i] })));
      }
      return;
    }

    if (this.marquee) {
      const m = this.marquee;
      this.marquee = null;
      this.liveDirty = true;
      if (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        this.tapSelect(w.x, w.y, p.t);
        return;
      }
      const r = {
        minX: Math.min(m.x0, m.x1),
        minY: Math.min(m.y0, m.y1),
        maxX: Math.max(m.x0, m.x1),
        maxY: Math.max(m.y0, m.y1),
      };
      const ids = this.scene.elements
        .filter((el) => !el.locked && !(el.type === 'stroke' && el.anchor) && within(boundsOf(el), r))
        .map((el) => el.id);
      this.lastEvent = `rectangle (${ids.length})`;
      const picked = expandToGroups(ids, this.scene.elements, this.enteredGroup);
      this.select(m.add ? [...new Set([...this.selection, ...picked])] : picked);
      return;
    }

    if (this.lasso) {
      const loop = this.lasso;
      // A fat stylus tip wanders a little during a tap; judge by where it ended up.
      const wasTap =
        this.lassoLength < TAP_LENGTH ||
        (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP && this.lassoLength < 60);
      this.lasso = null;
      this.liveDirty = true;
      if (wasTap) this.tapSelect(w.x, w.y, p.t);
      else this.lassoSelect(loop);
      return;
    }

    if (this.frameDraft) {
      const draft = this.frameDraft;
      this.frameDraft = null;
      this.liveDirty = true;
      if (Math.min(draft.w, draft.h) * this.camera.zoom < 16) {
        this.requestFrame();
        return;
      }
      // Frames sit under what they hold, so the whole page reads as before.
      this.lastEvent = 'frame';
      this.commit([this.scene.insert(draft, 0)]);
      this.select([draft.id]);
      this.request('placed');
      return;
    }

    if (this.shapeDraft) {
      const draft = this.shapeDraft;
      this.shapeDraft = null;
      this.liveDirty = true;
      const big = Math.max(draft.w, draft.h) * this.camera.zoom >= 8;
      if (big) {
        this.lastEvent = draft.kind;
        this.commit([this.scene.add(this.fitOnPage([draft])[0])]);
        // Picked at once, so it can be moved or restyled without going for Select.
        this.select([draft.id]);
        this.request('placed');
      } else {
        this.requestFrame();
      }
      return;
    }

    if (this.tool.type === 'text' || this.tool.type === 'sticky' || this.tool.type === 'table') {
      if (Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_LENGTH) this.placeOrEdit(w.x, w.y);
      return;
    }

    const live = this.live;
    const builder = this.builder;
    const snapped = this.snapped;
    this.live = null;
    this.builder = null;
    this.snapped = null;
    this.liveDirty = true;
    if (!live || !builder) {
      this.requestFrame();
      return;
    }
    if (snapped) {
      this.lastEvent = 'snapped';
      this.commit([this.scene.add(snapped)]);
      return;
    }
    this.lastEvent = this.rulerEdge ? 'ruled stroke' : 'stroke';
    const at = this.inkPoint(p.x, p.y);
    builder.add(at.x, at.y, p.t, p.pressure);
    // A quick scratch over something erases it, scratch and all, as one undo step.
    if (this.scribbleOut(live, p.t)) return;
    const writing = !this.rulerEdge && isWriting(live.pen, live.points, this.inkZoom());
    if (writing && (this.letters.on || this.neat !== 'off' || this.linesOn())) {
      this.addWritingStroke(live);
      return;
    }
    // A drawing, a ruled line or a highlight ends the line of writing.
    this.closeWords();
    this.commit(this.addStroke(this.anchorStroke(live)));
  }

  // ── Neat writing ──────────────────────────────────────────────────────────

  /**
   * A writing stroke lifts while neat writing or letters (or both) are on. With neat
   * writing it settles into a smooth line; either way it may finish the word before it.
   */
  private addWritingStroke(live: StrokeElement): void {
    let done = this.anchorStroke(live);
    if (this.neat !== 'off') {
      this.lastEvent = 'neat stroke';
      const { from, to } = smoothStroke(live.points, this.neat, this.inkZoom());
      done = { ...done, points: to };
      this.commit(this.addStroke(done));
      this.tween([{ from, to: done }], 110);
    } else {
      this.lastEvent = this.letters.on ? 'letter stroke' : 'lined stroke';
      this.commit(this.addStroke(done));
    }
    const finished = this.words.add({ id: done.id, points: done.points, t: performance.now() });
    if (finished) this.finishWord(finished);
    this.wordTimer = setTimeout(this.onWordPause, WORD_PAUSE_MS);
  }

  /** The pen has rested long enough: the word in progress is done. */
  private onWordPause = (): void => {
    if (this.busy()) return;
    const finished = this.words.finishPending();
    if (finished) this.finishWord(finished);
  };

  /** A word is finished: read it into letters, or just tidy it. */
  private finishWord(word: FinishedWord): void {
    if (this.letters.on) this.convertWord(word);
    else this.polishWord(word);
  }

  // ── Write as letters ──────────────────────────────────────────────────────

  /**
   * Sends a finished word to be read, in every chosen language at once. Readings are
   * placed in writing order. When one comes back and the word is still exactly as it was,
   * its ink is swapped for the same word in the handwriting font, as one undo step.
   */
  private convertWord(word: FinishedWord): void {
    this.finishTweens(word.ids);
    const els = word.ids.map((id) => this.scene.byId(id));
    if (els.some((el) => el?.type !== 'stroke')) return;
    const strokes = els as StrokeElement[];
    if (word.line.length === 0) this.letterLine = newLetterLine();
    const line = this.letterLine;
    const { langs, prefer, style, myWords } = this.letters;
    const reading = readWord(
      strokes.map((el) => el.points),
      {
        langs,
        prefer: line.lang ?? prefer,
        myWords,
        context: line.texts.join(' '),
        zoom: this.camera.zoom,
        accept: (text) => canTypeset(text, style),
      },
    );
    this.letterQueue = this.letterQueue
      .then(() => reading)
      .then((r) => this.placeWord(word, strokes, line, r))
      .catch((err) => console.error('Could not place the letters', err));
  }

  /**
   * Draws a read word in place of its ink. With neat writing on, the letters also move
   * towards the line: its level (or the rule), its letter size and its word spacing.
   */
  private placeWord(word: FinishedWord, strokes: StrokeElement[], line: LetterLine, reading: Reading | null): void {
    // Erased, moved or undone while it was being read: leave things as they are.
    if (!this.letters.on || strokes.some((el) => this.scene.byId(el.id) !== el)) return;
    if (!reading) {
      if (!this.lettersWarned) {
        this.lettersWarned = true;
        this.request('letters-offline');
      }
      // Unread words still get tidied when neat writing is on.
      this.polishWord(word);
      return;
    }
    // Written in a table cell: the word becomes the cell's text.
    if (strokes[0].anchor) {
      this.wordIntoCell(word, strokes, reading.text);
      return;
    }

    const m = wordMetrics(strokes.map((el) => el.points));
    const k = this.neat === 'off' ? 0 : NEAT.levels[this.neat].k;
    const placed = line === this.letterLine ? line.words : [];
    const median = (v: number[]) => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)];
    let xHeight = m.xHeight;
    let baseline = m.baseline;
    let x = m.minX;
    if (placed.length) {
      const lineX = median(placed.map((w) => w.xHeight));
      const lineBase = median(placed.map((w) => w.baseline));
      const onRule = this.ruleAt(m.minX, lineBase);
      const target = onRule && (k || this.linesOn()) ? onRule(lineBase) : lineBase;
      xHeight = Math.min(xHeight * 1.18, Math.max(xHeight * 0.85, xHeight + k * (lineX - xHeight)));
      baseline += (k || (this.linesOn() ? 1 : 0)) * (target - baseline);
      const prev = placed[placed.length - 1];
      const gaps = placed.slice(1).map((w, i) => w.minX - placed[i].maxX);
      const minGap = xHeight * 0.45;
      if (gaps.length && k) x += k * (prev.maxX + Math.max(minGap, median(gaps)) - x);
      x = Math.max(x, prev.maxX + minGap);
    } else if (k || this.linesOn()) {
      // The first word on a rule sets the line; it goes onto its rule.
      const onRule = this.ruleAt(m.minX, baseline);
      if (onRule) baseline = onRule(baseline);
    }

    const first = strokes[0];
    const letters = typesetWord(reading.text, {
      x,
      baseline,
      xHeight,
      style: this.letters.style,
      pen: first.pen,
      color: first.color,
      size: first.size,
      // As wide as it was written (at the size it is now drawn), leaning the same way.
      match: this.letters.matchStyle ? { slant: m.slant, width: (m.maxX - m.minX) * (xHeight / m.xHeight) } : undefined,
    });
    if (letters.length === 0) return;
    const patches: Patch[] = [];
    for (const el of strokes) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    for (const el of letters) patches.push(this.scene.add(el));
    this.lastEvent = `letters (${reading.lang}): ${reading.text}`;
    this.commit(patches, true);
    this.reveal(letters, 240);

    const after = wordMetrics(letters.map((el) => el.points));
    this.words.settle(word.ids, after);
    if (line === this.letterLine) {
      line.texts.push(reading.text);
      line.lang = reading.lang;
      line.words.push({ baseline, xHeight, minX: after.minX, maxX: after.maxX });
    }
  }

  /** Let new strokes draw themselves in, all together, start to end. */
  private reveal(els: StrokeElement[], ms: number): void {
    const start = performance.now();
    for (const el of els) {
      this.tweens.set(el.id, { from: null, to: el, start, ms });
      this.scene.replace(el, { ...el, points: el.points.slice(0, 6) });
    }
    if (this.tweens.size && !this.tweenRaf) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  }

  /** A finished word eases onto its line, as one step that undo can take back. */
  private polishWord(word: FinishedWord): void {
    if (this.neat === 'off' && !this.linesOn()) return;
    this.finishTweens(word.ids);
    const els = word.ids.map((id) => this.scene.byId(id));
    // Something in it was erased or changed meanwhile: leave it, and start afresh.
    if (els.some((el) => el?.type !== 'stroke')) {
      this.closeWords();
      return;
    }
    const strokes = els as StrokeElement[];
    const m = wordMetrics(strokes.map((el) => el.points));
    const rule = this.ruleAt(m.minX, m.baseline);
    let t;
    if (this.neat === 'off') {
      // Only onto the line: a word written near a rule settles its baseline on it.
      const target = rule ? rule(m.baseline) : m.baseline;
      const dy = target - m.baseline;
      t =
        Math.abs(dy) > 0.5 && Math.abs(dy) < m.xHeight * 1.2
          ? { ...IDENTITY, cx: m.cx, cy: m.cy, ty: Math.round(dy * 1000) / 1000 }
          : IDENTITY;
    } else {
      t = polishLine([...word.line, m], {
        level: this.neat,
        ruled: this.paper.pattern === 'ruled',
        rule: rule ?? undefined,
      });
    }
    if (isIdentity(t)) {
      this.words.settle(word.ids, m);
      return;
    }
    const moved = strokes.map((el) => ({ ...el, points: applyTransform(el.points, t) }));
    const patches = strokes.map((el, i) => this.scene.replace(el, moved[i])!);
    this.lastEvent = 'neat word';
    this.commit(patches, true);
    this.tween(
      strokes.map((el, i) => ({ from: el.points, to: moved[i] })),
      220,
    );
    this.words.settle(word.ids, transformMetrics(m, t));
  }

  /** Forget the line being written; the next stroke starts a new one. */
  private closeWords(): void {
    clearTimeout(this.wordTimer);
    this.words.reset();
  }

  /** Ease strokes from their old points to where they now are. */
  private tween(pairs: { from: number[]; to: StrokeElement }[], ms: number): void {
    const start = performance.now();
    for (const { from, to } of pairs) {
      if (from.length !== to.points.length) continue;
      this.tweens.set(to.id, { from, to, start, ms });
      this.scene.replace(to, { ...to, points: from });
    }
    if (this.tweens.size && !this.tweenRaf) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  }

  private stepTweens = (): void => {
    this.tweenRaf = 0;
    const now = performance.now();
    for (const [id, tw] of this.tweens) {
      const k = Math.min(1, (now - tw.start) / tw.ms);
      if (k >= 1) {
        this.scene.replace(tw.to, tw.to);
        this.tweens.delete(id);
        continue;
      }
      const e = easeOutCubic(k);
      const target = tw.to.points;
      const from = tw.from;
      const points = from
        ? from.map((v, i) => v + (target[i] - v) * e)
        : target.slice(0, Math.max(6, Math.round((target.length / 3) * e) * 3));
      this.scene.replace(tw.to, { ...tw.to, points });
    }
    this.sceneDirty = true;
    this.requestFrame();
    if (this.tweens.size) this.tweenRaf = requestAnimationFrame(this.stepTweens);
  };

  /** Put strokes that are still easing (these, or all) straight where they end up. */
  private finishTweens(ids?: string[]): void {
    if (this.tweens.size === 0) return;
    for (const [id, tw] of this.tweens) {
      if (ids && !ids.includes(id)) continue;
      this.scene.replace(tw.to, tw.to);
      this.tweens.delete(id);
    }
    if (this.tweens.size === 0) {
      cancelAnimationFrame(this.tweenRaf);
      this.tweenRaf = 0;
    }
    this.sceneDirty = true;
    this.requestFrame();
  }

  private strokeCancel(reason: CancelReason): void {
    this.clearTimers();
    // The touch was a pan or a palm, not the next letter: the word may still finish.
    if (this.words.pending) this.wordTimer = setTimeout(this.onWordPause, WORD_PAUSE_MS);
    this.report({ kind: 'end' });
    this.lastEvent = `cancelled (${reason})`;
    this.rulerDrag = null;
    this.handPan = null;
    if (this.laserLive) {
      // The touch was not a pointer after all: its trail goes at once.
      this.laser = this.laser.filter((trail) => trail !== this.laserLive);
      this.laserLive = null;
    }

    if (this.erasing) {
      // Holding the eraser still on one spot is deliberate; every other reason means the
      // touch was never meant to erase, so what it removed comes back.
      this.finishErase(reason === 'held');
      return;
    }

    if (this.colDrag) {
      const d = this.colDrag;
      this.colDrag = null;
      this.scene.replace(d.current, d.original);
      for (const ink of d.inkBefore) this.scene.replace(ink, ink);
      this.refreshFrame();
    }

    if (this.transforming) {
      const t = this.transforming;
      this.transforming = null;
      this.guides = [];
      if (t.added) t.current.forEach((el) => this.scene.remove(el));
      else t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
      this.frame = t.frame0;
      this.sceneDirty = true;
      if (t.added) this.refreshFrame();
    }

    this.marquee = null;
    this.frameDraft = null;
    this.lasso = null;
    this.shapeDraft = null;
    this.live = null;
    this.builder = null;
    this.snapped = null;
    this.liveDirty = true;
    this.requestFrame();
  }

  private clearTimers(): void {
    clearTimeout(this.holdTimer);
    clearTimeout(this.pressTimer);
  }

  // ── Hold to snap, long press to select ────────────────────────────────────

  /** The pen has rested at the end of a stroke: tidy it into the shape it resembles. */
  private onHold = (): void => {
    const live = this.live;
    if (!live || !this.builder || this.snapped || this.tool.type !== 'pen') return;
    const guess = recognizeShape(this.builder.points);
    if (!guess) return;
    if (Math.max(guess.w, guess.h) * this.camera.zoom < 40) return;

    if (guess.kind === 'line') {
      // A straight line keeps its pen, so pencil stays pencil and highlighter stays see-through.
      const dx = (Math.cos(guess.rotation) * guess.w) / 2;
      const dy = (Math.sin(guess.rotation) * guess.w) / 2;
      this.snapped = {
        ...live,
        points: [guess.cx - dx, guess.cy - dy, 0.5, guess.cx + dx, guess.cy + dy, 0.5],
      };
    } else if (!PENS[live.pen].tints) {
      this.snapped = {
        id: live.id,
        type: 'shape',
        kind: guess.kind,
        cx: guess.cx,
        cy: guess.cy,
        w: guess.w,
        h: guess.h,
        rotation: guess.rotation,
        apex: guess.apex,
        color: live.color,
        size: Math.max(1.5, live.size),
      };
    } else {
      return;
    }
    this.liveDirty = true;
    this.requestFrame();
  };

  private armLongPress(): void {
    clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(this.onLongPress, PRESS_MS);
  }

  /** Pressing and holding on something selects it, whatever tool is in hand. */
  private onLongPress = (): void => {
    if (this.arbiter.mode !== 'stroke' || this.arbiter.strokeTravel > PRESS_SLOP) return;
    const w = screenToWorld(this.camera, this.downX, this.downY);
    const hit = this.topmostAt(w.x, w.y);
    // Nothing there: offer to paste at that spot.
    // The stroke is kept going: a pen pausing before it writes must not lose its line. If
    // it lifts without moving, the dot goes and the menu stays; if it writes on, the menu goes.
    if (!hit) {
      this.pasteArmed = true;
      this.openMenu(this.downX, this.downY);
      return;
    }
    // Locked things, such as the pages of a document, are for writing on, not picking up.
    if (hit.locked) return;
    this.arbiter.abandonStroke();
    this.lastEvent = 'long press';
    this.select([hit.id]);
    this.request('use-lasso');
    this.openMenu(this.downX, this.downY);
  };

  // ── Class mode: pages ─────────────────────────────────────────────────────

  /** The paper as it stands, for the interface to keep in step after the engine changed it. */
  currentPaper(): Paper {
    return this.paper;
  }

  /** Undo or redo of a page layout change puts the paper back too. */
  private restorePaper = (paper: Paper): void => {
    this.paper = paper;
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.liveDirty = true;
    this.viewMoved = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
    const setup = this.pages();
    if (setup) this.settleOnPages();
  };

  private layoutChanged(a: PageSetup, b: PageSetup): boolean {
    return (
      a.size !== b.size || a.orientation !== b.orientation || flowOf(a) !== flowOf(b) || a.x !== b.x || a.y !== b.y
    );
  }

  /**
   * New page size, orientation or flow: each page's writing goes with its page, keeping
   * its place from the page's top-left corner, and shrinks to fit a smaller page. One
   * step to undo, paper and all.
   */
  private relayoutPages(before: Paper, after: Paper): void {
    const was = activePages(before)!;
    const now = activePages(after)!;
    this.commitEditing();
    this.select([]);
    const count = this.pageTotal(was);
    const a = pageSize(was);
    const b = pageSize(now);
    const scale = Math.min(1, b.w / a.w, b.h / a.h);
    const patches: Patch[] = [];
    for (let i = 0; i < count; i++) {
      const from = pageRect(was, i);
      const to = pageRect(now, i);
      const sim: Similarity = {
        ox: from.minX,
        oy: from.minY,
        scale,
        rotation: 0,
        dx: to.minX - from.minX,
        dy: to.minY - from.minY,
      };
      if (scale === 1 && sim.dx === 0 && sim.dy === 0) continue;
      for (const el of this.onPage(was, i)) {
        const p = this.scene.replace(el, transformElement(el, sim));
        if (p) patches.push(p);
      }
    }
    const paper: Paper = { ...after, pages: { ...now, minPages: Math.max(now.minPages, count) } };
    patches.push({ op: 'paper', before, after: paper });
    this.paper = paper;
    this.pageCountCache = null;
    this.lastEvent = 'page layout';
    this.commit(patches);
    this.persist('meta');
    this.request('paper');
    this.goToPage(0);
  }

  /**
   * Where a text box tapped at (x, y) starts on a page: its left edge on the writing
   * margin when tapped near it, and its first line's baseline on the nearest rule. On a
   * canvas, just where it was tapped. `y` is the box's middle.
   */
  private textSpot(x: number, y: number, fontSize: number): { x: number; y: number } {
    const setup = this.pages();
    if (!setup) return { x, y };
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    const left = pageRect(setup, i).minX + writingLeft(setup);
    const near = Math.abs(x - left) < 6 * (96 / 25.4);
    // The first baseline sits about a third of the type size below the line's middle.
    const drop = fontSize * 0.32;
    const rule = ruleNear(setup, this.paper, i, y + drop);
    return { x: near ? left : x, y: rule !== null ? rule - drop : y };
  }

  // ── The zoom writing box ──────────────────────────────────────────────────

  /** Open or close the zoom writing box (pages only). */
  setZoomBox(on: boolean): void {
    const setup = this.pages();
    if (!on || !setup) {
      if (this.box) {
        this.box.el.remove();
        this.box = null;
        this.boxIds.clear();
        this.liveDirty = true;
        this.requestFrame();
        this.syncState();
      }
      return;
    }
    if (this.box) return;
    const el = document.createElement('div');
    el.className = 'zoom-box';
    const scene = document.createElement('canvas');
    const live = document.createElement('canvas');
    for (const c of [scene, live]) {
      Object.assign(c.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
      el.append(c);
    }
    this.host.append(el);
    const rect = this.measureBox(el);
    const renderer = new Renderer(scene, live);
    renderer.resize(rect.width, rect.height, Math.min(window.devicePixelRatio || 1, 3));
    const factor = this.boxFactor;
    const i = this.pageInView()?.index ?? 0;
    const page = pageRect(setup, i);
    const viewTop = this.camera.y + this.insets.top / this.camera.zoom;
    const zoom = factor * this.pageFitZoom({ ...setup, flow: 'scroll' });
    // It starts on the first writing line in view (below the header), at the margin.
    const g = pageGuides(setup);
    const h = rect.height / zoom;
    const firstLine = page.minY + g.top + g.step;
    const y = Math.max(firstLine, viewTop + h * 0.66) - h * 0.66;
    const target = targetAt(setup, this.paper, i, rect, zoom, page.minX, y);
    this.box = { el, renderer, rect, target, factor };
    this.lastEvent = 'zoom box';
    this.boxDirty = true;
    this.liveDirty = true;
    this.keepTargetInView();
    this.requestFrame();
    this.syncState();
  }

  /** Magnify the box more or less (2× to 4× the page fit). */
  setZoomBoxFactor(factor: number): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    b.factor = Math.max(BOX_FACTOR_MIN, Math.min(BOX_FACTOR_MAX, factor));
    this.boxFactor = b.factor;
    const zoom = b.factor * this.pageFitZoom({ ...setup, flow: 'scroll' });
    this.setBoxTarget(targetAt(setup, this.paper, b.target.page, b.rect, zoom, b.target.x, b.target.y));
    this.syncState();
  }

  /** Move the box back or on along the line, or to the start of the next line. */
  zoomBoxMove(to: 'back' | 'on' | 'line'): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    this.setBoxTarget(
      to === 'line' ? nextLine(setup, this.paper, b.target) : nudge(setup, b.target, to === 'on' ? 1 : -1),
    );
  }

  zoomBoxFactor(): number | null {
    return this.box?.factor ?? null;
  }

  private measureBox(el: HTMLElement): BoxRect {
    const r = el.getBoundingClientRect();
    const host = this.host.getBoundingClientRect();
    return {
      left: r.left - host.left,
      top: r.top - host.top,
      width: Math.max(1, r.width),
      height: Math.max(1, r.height),
    };
  }

  /** The magnification ink is written at: the box's while writing in it, else the page's. */
  private inkZoom(): number {
    return this.boxStroke && this.box ? boxZoom(this.box.target, this.box.rect) : this.camera.zoom;
  }

  /**
   * A point a pointer reported, as the canvas should see it: in the box, the spot on the
   * page it stands for, given as screen coordinates of the main view.
   */
  private mapIn(id: number, x: number, y: number): { x: number; y: number } {
    const b = this.box;
    if (!b || !this.boxIds.has(id)) return { x, y };
    const w = boxToWorld(b.target, b.rect, x, y);
    this.boxInkRight = Math.max(this.boxInkRight, w.x);
    return worldToScreen(this.camera, w.x, w.y);
  }

  private setBoxTarget(t: ZoomTarget): void {
    if (!this.box) return;
    this.box.target = t;
    this.boxDirty = true;
    this.liveDirty = true;
    this.keepTargetInView();
    this.requestFrame();
  }

  /** After writing in the box: move on along the line when the writing nears its end. */
  private boxAfterStroke(): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup || !isFinite(this.boxInkRight)) return;
    const next = advance(setup, this.paper, b.target, this.boxInkRight);
    if (next !== b.target) this.setBoxTarget(next);
  }

  /** A tap on the page: the box writes there next. */
  private boxTargetTo(x: number, y: number): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    const zoom = boxZoom(b.target, b.rect);
    this.setBoxTarget(targetAt(setup, this.paper, i, b.rect, zoom, x - b.target.w * 0.1, y - b.target.h * 0.6));
  }

  private startTargetDrag(e: PointerEvent, x: number, y: number): boolean {
    const b = this.box;
    if (!b) return false;
    const w = screenToWorld(this.camera, x, y);
    const t = b.target;
    if (w.x < t.x || w.x > t.x + t.w || w.y < t.y || w.y > t.y + t.h) return false;
    this.targetDrag = { id: e.pointerId, dx: w.x - t.x, dy: w.y - t.y };
    this.capture(e.pointerId);
    return true;
  }

  private dragTarget(x: number, y: number): void {
    const setup = this.pages();
    const b = this.box;
    const d = this.targetDrag;
    if (!b || !setup || !d) return;
    const w = screenToWorld(this.camera, x, y);
    const i = pageOf(setup, this.pageTotal(setup), { minX: w.x, minY: w.y, maxX: w.x, maxY: w.y });
    const zoom = boxZoom(b.target, b.rect);
    b.target = targetAt(setup, this.paper, i, b.rect, zoom, w.x - d.dx, w.y - d.dy);
    this.boxDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }

  /** The page view follows the target, so you can see where the box is writing. */
  private keepTargetInView(): void {
    const setup = this.pages();
    const b = this.box;
    if (!b || !setup) return;
    const z = this.camera.zoom;
    const t = b.target;
    const top = (t.y - this.camera.y) * z;
    const bottom = (t.y + t.h - this.camera.y) * z;
    const left = (t.x - this.camera.x) * z;
    const right = (t.x + t.w - this.camera.x) * z;
    const free = { top: this.insets.top, bottom: b.rect.top - 8 };
    let { x, y } = this.camera;
    if (top < free.top || bottom > free.bottom) y = t.y - (free.top + (free.bottom - free.top) * 0.3) / z;
    if (left < 0 || right > this.width) x = t.x + t.w / 2 - this.width / 2 / z;
    if (x !== this.camera.x || y !== this.camera.y) this.animateTo(this.pagesView(setup, { x, y, zoom: z }), 240);
  }

  /** Paint the box: the page under the target, magnified, with the stroke being drawn. */
  private drawBox(env: Omit<PaintEnv, 'paperDark'>): void {
    const b = this.box;
    if (!b) return;
    const cam = { x: b.target.x, y: b.target.y, zoom: boxZoom(b.target, b.rect) };
    b.renderer.drawScene(cam, this.scene.elements, this.paper, { ...env, pageGhost: false });
    b.renderer.drawLive(
      cam,
      { element: this.snapped ?? this.live, cursor: null, lasso: null, frame: null },
      this.paper,
      env,
    );
    this.boxDirty = false;
  }

  /** On ruled pages with "Writing sits on the lines", finished words settle onto the lines. */
  private linesOn(): boolean {
    const setup = this.pages();
    return !!setup && setup.lines !== false && this.paper.pattern === 'ruled';
  }

  /**
   * The rules writing at (x, y) settles onto: a page's own printed lines on pages, the
   * even ruling on a ruled canvas. Null where there are none (blank paper, a page's
   * header or foot).
   */
  private ruleAt(x: number, y: number): ((y: number) => number) | null {
    if (this.paper.pattern !== 'ruled') return null;
    const setup = this.pages();
    if (!setup) return (v) => Math.round(v / NEAT.ruleStep) * NEAT.ruleStep;
    const i = pageOf(setup, this.pageTotal(setup), { minX: x, minY: y, maxX: x, maxY: y });
    if (ruleNear(setup, this.paper, i, y) === null) return null;
    return (v) => ruleNear(setup, this.paper, i, v) ?? v;
  }

  /** Whether a world point is somewhere things may be written: anywhere on a canvas, on a page on pages. */
  private onAPage(x: number, y: number): boolean {
    const setup = this.pages();
    return !setup || pageAt(setup, this.pageTotal(setup), x, y) !== null;
  }

  /**
   * On pages: the same elements, brought fully onto the page that holds them (slid in,
   * and shrunk when larger than the page). Elements already on their page come back
   * unchanged (the same objects), so callers can tell what moved.
   */
  private fitOnPage<T extends SceneElement>(els: T[]): T[] {
    const setup = this.pages();
    const b = setup && els.length ? unionBounds(els) : null;
    if (!setup || !b) return els;
    const count = this.pageTotal(setup);
    const f = fitOnto(b, pageRect(setup, pageOf(setup, count, b)));
    if (f.scale === 1 && Math.abs(f.dx) < 0.01 && Math.abs(f.dy) < 0.01) return els;
    const sim: Similarity = { ox: f.ox, oy: f.oy, scale: f.scale, rotation: 0, dx: f.dx, dy: f.dy };
    return els.map((el) => transformElement(el, sim) as T);
  }

  /** Writing that lies wholly outside every page (from before pages were strict). */
  private offPageElements(): SceneElement[] {
    const setup = this.pages();
    if (!setup) return [];
    const count = this.pageTotal(setup);
    const rects = Array.from({ length: count }, (_, i) => pageRect(setup, i));
    return this.scene.elements.filter((el) => {
      if (el.type === 'stroke' && el.anchor) return false;
      const b = boundsOf(el);
      return !rects.some((r) => b.maxX > r.minX && b.minX < r.maxX && b.maxY > r.minY && b.minY < r.maxY);
    });
  }

  /** Whether some writing lies outside the pages, for the interface to offer to fix. */
  hasOffPageWriting(): boolean {
    return this.offPageElements().length > 0;
  }

  /** Move everything lying outside the pages onto a new last page, fitted to it, as one step. */
  bringOntoPage(): void {
    const setup = this.pages();
    const outside = this.offPageElements();
    if (!setup || !outside.length) return;
    this.commitEditing();
    this.select([]);
    const ids = new Set(outside.map((el) => el.id));
    const moving = this.withTableInk(outside).filter((el) => ids.has(el.id) || (el.type === 'stroke' && el.anchor));
    const b = unionBounds(moving)!;
    const count = this.pageTotal(setup);
    const r = pageRect(setup, count);
    const inset = 12 * (96 / 25.4);
    const scale = Math.min(
      1,
      (r.maxX - r.minX - inset * 2) / (b.maxX - b.minX || 1),
      (r.maxY - r.minY - inset * 2) / (b.maxY - b.minY || 1),
    );
    const sim: Similarity = {
      ox: b.minX,
      oy: b.minY,
      scale,
      rotation: 0,
      dx: r.minX + inset - b.minX,
      dy: r.minY + inset - b.minY,
    };
    const patches: Patch[] = [];
    for (const el of moving) {
      const p = this.scene.replace(el, transformElement(el, sim));
      if (p) patches.push(p);
    }
    this.setMinPages(count + 1);
    this.lastEvent = 'brought onto a page';
    this.commit(patches);
    this.goToPage(count);
  }

  /** The pages in use, or null on the endless canvas. */
  private pages(): PageSetup | null {
    return activePages(this.paper);
  }

  private pageTotal(setup: PageSetup): number {
    if (this.pageCountCache === null || setup !== this.paper.pages) {
      const n = pageCount(setup, unionBounds(this.scene.elements));
      if (setup !== this.paper.pages) return n;
      this.pageCountCache = n;
    }
    return this.pageCountCache;
  }

  /** The page in the middle of the view, and how many there are. */
  private pageInView(): { index: number; count: number } | null {
    const setup = this.pages();
    if (!setup || !this.width) return null;
    const count = this.pageTotal(setup);
    const mid = this.camera.y + this.height / 2 / this.camera.zoom;
    return {
      index: Math.min(count - 1, pageIndexAt(setup, this.camera.x + this.width / 2 / this.camera.zoom, mid)),
      count,
    };
  }

  /**
   * The view of page `i` at the fit zoom. Scrolling: its width across the screen, its top
   * just below the top bar. Flipping: the whole page (or the pair it is in, two side by
   * side on a wide landscape screen) in the space between the bars.
   */
  private pageCamera(setup: PageSetup, i: number): Camera {
    if (flowOf(setup) === 'flip') return this.flipCamera(setup, i, this.pageFitZoom(setup));
    const { w } = pageSize(setup);
    const zoom = this.pageFitZoom(setup);
    const r = pageRect(setup, i);
    const cam = { x: r.minX + w / 2 - this.midX() / zoom, y: r.minY - this.insets.top / zoom, zoom };
    // Near the end there may be no room to bring the page to the top; settle where it can.
    return this.pagesView(setup, cam);
  }

  /** Flipping on a wide landscape screen shows two pages side by side, like an open book. */
  private spread(setup: PageSetup): boolean {
    return flowOf(setup) === 'flip' && this.width > this.height * 1.15 && this.width >= 700;
  }

  /** Flipping: the first page of the pair (or the page alone) that holds page `i`. */
  private flipStart(setup: PageSetup, i: number): number {
    return this.spread(setup) ? i - (i % 2) : i;
  }

  /** Flipping: the page (or pair) holding page `i`, in world units. */
  private flipRect(setup: PageSetup, i: number): Bounds {
    const start = this.flipStart(setup, i);
    const a = pageRect(setup, start);
    const b = this.spread(setup) && start + 1 < this.pageTotal(setup) ? pageRect(setup, start + 1) : a;
    return {
      minX: a.minX,
      minY: a.minY,
      maxX: this.spread(setup) ? a.maxX + (a.maxX - a.minX) + PAGE_GAP : b.maxX,
      maxY: a.maxY,
    };
  }

  /** Flipping: page `i` (and its partner) centred in the space between the bars. */
  private flipCamera(setup: PageSetup, i: number, zoom: number): Camera {
    const r = this.flipRect(setup, i);
    const cx = (r.minX + r.maxX) / 2;
    const cy = (r.minY + r.maxY) / 2;
    const midY = (this.insets.top + (this.height - this.insets.bottom)) / 2;
    return { x: cx - this.midX() / zoom, y: cy - midY / zoom, zoom };
  }

  /** The middle of the screen space the pages have, past any side panel. */
  private midX(): number {
    return this.insets.left + (this.width - this.insets.left - this.insets.right) / 2;
  }

  /** The width the pages have, past any side panel. */
  private availW(): number {
    return Math.max(120, this.width - this.insets.left - this.insets.right);
  }

  /** Whether the zoom is at the page fit (the page held steady), within a few percent. */
  private atFit(setup: PageSetup, zoom: number, within = 0.03): boolean {
    return Math.abs(zoom / this.pageFitZoom(setup) - 1) < within;
  }

  private applyPageFit(): void {
    const setup = this.pages();
    if (!setup || !this.width || !(this.fitPageOnOpen || this.placeOnOpen)) return;
    // A note saved on another screen opens with its pages placed for this one.
    this.camera = this.fitPageOnOpen ? this.pageCamera(setup, 0) : this.pagesView(setup, this.camera);
    this.fitPageOnOpen = false;
    this.placeOnOpen = false;
  }

  /** Go to a page, keeping the zoom when it already fits the page. */
  goToPage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    this.animateTo(this.pageCamera(setup, Math.max(0, Math.min(i, this.pageTotal(setup) - 1))), 380);
  }

  /**
   * After a pan or pinch: ease back onto the pages. The first page never slides up under
   * the top bar and the last one never sinks below the toolbar; a page narrower than the
   * screen sits in the middle; zoom stays between a few pages at once and close work.
   */
  private settleOnPages(snap = false): void {
    const setup = this.pages();
    if (!setup || !this.width) return;
    const target = this.pagesView(setup, this.camera, snap);
    const c = this.camera;
    if (
      Math.abs(target.zoom - c.zoom) / c.zoom > 0.005 ||
      Math.abs(target.x - c.x) * c.zoom > 1 ||
      Math.abs(target.y - c.y) * c.zoom > 1
    ) {
      this.animateTo(target, 260);
    }
  }

  /**
   * The nearest view to `cam` that keeps the pages well placed on screen. With `snap`
   * (a pinch just ended), a zoom close to the fit goes back to it.
   */
  private pagesView(setup: PageSetup, cam: Camera, snap = false): Camera {
    const count = this.pageTotal(setup);
    const all = pagesBounds(setup, count);
    const fit = this.pageFitZoom(setup);
    const flip = flowOf(setup) === 'flip';
    // Zoomed out to see about three pages at most (flipping: never past the whole page);
    // in to eight times the fit.
    let zoom = Math.max(fit * (flip ? 1 : 0.3), Math.min(MAX_ZOOM, fit * 8, cam.zoom));
    if (this.atFit(setup, zoom, snap ? 0.12 : 0.03)) zoom = fit;
    // A zoom pulled back stays centred on the middle of the screen.
    const mid = { x: cam.x + this.midX() / cam.zoom, y: cam.y + this.height / 2 / cam.zoom };
    const viewW = this.availW() / zoom;
    const viewH = this.height / zoom;
    const leftEdge = this.insets.left / zoom;

    if (flip) {
      const i = Math.min(count - 1, pageIndexAt(setup, mid.x, mid.y));
      // At the fit, the page (or pair) sits whole and still; turning is by swiping.
      if (zoom === fit) return this.flipCamera(setup, i, fit);
      // Zoomed in: move about within the page (or pair) in view.
      const r = this.flipRect(setup, i);
      const slack = 24 / zoom;
      const x = Math.max(r.minX - slack, Math.min(mid.x - viewW / 2, r.maxX + slack - viewW)) - leftEdge;
      const y = Math.max(
        r.minY - this.insets.top / zoom,
        Math.min(mid.y - viewH / 2, r.maxY + this.insets.bottom / zoom - viewH),
      );
      return { x, y, zoom };
    }

    let x = mid.x - viewW / 2;
    let y = mid.y - viewH / 2;
    const slack = 24 / zoom;
    const colW = all.maxX - all.minX;
    // At the fit the page holds still side to side: only up and down.
    if (zoom === fit || colW + slack * 2 <= viewW) x = all.minX + colW / 2 - viewW / 2;
    else x = Math.max(all.minX - slack, Math.min(x, all.maxX + slack - viewW));
    // x so far is the left edge of the pages' space; the camera starts at the screen's.
    x -= leftEdge;

    const top = this.insets.top / zoom;
    const bottom = this.insets.bottom / zoom;
    const ghost = ghostRect(setup, count);
    const yMin = all.minY - top;
    const yMax = Math.max(yMin, ghost.maxY + bottom - viewH);
    y = Math.max(yMin, Math.min(y, yMax));
    return { x, y, zoom };
  }

  /**
   * The page fit: scrolling, the page across the screen; flipping, the whole page (or
   * pair) between the bars. Never past a little over life size.
   */
  private pageFitZoom(setup: PageSetup): number {
    const { w, h } = pageSize(setup);
    if (flowOf(setup) === 'flip') {
      const across = this.spread(setup) ? w * 2 + PAGE_GAP : w;
      const tall = Math.max(120, this.height - this.insets.top - this.insets.bottom - 8);
      return Math.max(0.1, Math.min(1.25, (this.availW() - 24) / across, tall / h));
    }
    return Math.max(0.2, Math.min(1.25, (this.availW() - 16) / w));
  }

  /**
   * How much of the screen the controls cover at the top and bottom, in screen pixels, so
   * pages can settle clear of them. Measured by the interface.
   */
  setViewInsets(top: number, bottom: number, left = 0, right = 0): void {
    const i = this.insets;
    if ([top - i.top, bottom - i.bottom, left - i.left, right - i.right].every((d) => Math.abs(d) < 1)) return;
    const sideways = Math.abs(left - i.left) >= 1 || Math.abs(right - i.right) >= 1;
    this.insets = { top, bottom, left, right };
    // A side panel came or went: the pages move over to make room.
    if (sideways) this.settleOnPages(true);
  }

  // ── Page headers ──────────────────────────────────────────────────────────

  /** The note's title, which page headers show as their topic. */
  setNoteTitle(title: string): void {
    if (title === this.noteTitle) return;
    this.noteTitle = title;
    this.sceneDirty = true;
    this.requestFrame();
  }

  /** What page `i`'s header says: its own topic and date, or the note's title. */
  pageHeader(i: number): { topic: string; date: string } {
    const h = this.pages()?.headers?.[i];
    return { topic: h?.topic ?? this.noteTitle, date: h?.date ?? '' };
  }

  /** Change page `i`'s header. */
  setPageHeader(i: number, header: { topic: string; date: string }): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      // The same as the title means following the title, should it change later.
      headers[i] = { topic: header.topic === this.noteTitle ? undefined : header.topic, date: header.date };
      return { ...s, headers };
    });
  }

  /** The header line on page `i` was tapped: the interface offers to change it. */
  private headerAt(x: number, y: number): number | null {
    const setup = this.pages();
    if (!setup?.header) return null;
    const i = pageAt(setup, this.pageTotal(setup), x, y);
    if (i === null) return null;
    const top = pageRect(setup, i).minY;
    const local = y - top;
    const mm = 96 / 25.4;
    return local > 8 * mm && local < 25 * mm ? i : null;
  }

  /** The page whose header the interface should open for editing. */
  headerToEdit(): number | null {
    return this.headerEdit;
  }

  /** With pages adding themselves: writing that reaches into the last page adds another. */
  private growPages(): void {
    const setup = this.pages();
    if (!setup?.auto) return;
    const content = unionBounds(this.scene.elements);
    if (!content) return;
    const count = this.pageTotal(setup);
    const last = pageRect(setup, count - 1);
    const line = last.minY + (last.maxY - last.minY) * 0.75;
    const reached = this.scene.elements.some((el) => {
      const b = boundsOf(el);
      return b.maxY > line && pageOf(setup, count, b) === count - 1 && intersects(b, last);
    });
    if (reached) this.setMinPages(count + 1);
  }

  private setMinPages(n: number): void {
    const setup = this.paper.pages;
    if (!setup || setup.minPages === n) return;
    const count = Math.max(1, n);
    // New pages are dated the day they appear.
    this.paper = { ...this.paper, pages: { ...setup, minPages: count, headers: this.headersFor(setup, count) } };
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
    this.syncState();
  }

  /** A page more at the end, and the view goes to it. */
  addPage(): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.lastEvent = 'add page';
    this.setMinPages(count + 1);
    const next = this.pages();
    if (next) this.animateTo(this.pageCamera(next, count), 420);
  }

  private ghostAt(x: number, y: number): boolean {
    const setup = this.pages();
    if (!setup) return false;
    const g = ghostRect(setup, this.pageTotal(setup));
    return x >= g.minX && x <= g.maxX && y >= g.minY && y <= g.maxY;
  }

  private tappedGhost(p: PointerSample): boolean {
    if (!this.pages() || this.tool.type === 'lasso') return false;
    if (Math.hypot(p.x - this.downX, p.y - this.downY) > TAP_LENGTH || p.t - this.strokeStartT > 350) return false;
    const a = screenToWorld(this.camera, this.downX, this.downY);
    return this.ghostAt(a.x, a.y);
  }

  /** Everything on page `i`: what has its centre there (handwriting in a table goes with it). */
  private onPage(setup: PageSetup, i: number): SceneElement[] {
    const tables = new Set<string>();
    const out: SceneElement[] = [];
    for (const el of this.scene.elements) {
      if (el.type === 'stroke' && el.anchor) continue;
      const b = boundsOf(el);
      if (pageIndexAt(setup, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2) !== i) continue;
      out.push(el);
      if (el.type === 'table') tables.add(el.id);
    }
    for (const el of this.scene.elements) {
      if (el.type === 'stroke' && el.anchor && tables.has(el.anchor.table)) out.push(el);
    }
    return out;
  }

  private shift(els: SceneElement[], dx: number, dy: number, patches: Patch[]): void {
    const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    for (const el of els) {
      const p = this.scene.replace(el, transformElement(el, move));
      if (p) patches.push(p);
    }
  }

  /** Change the page setup itself (headers, page count) and tell the interface. */
  private updateSetup(change: (s: PageSetup) => PageSetup): void {
    const setup = this.paper.pages;
    if (!setup) return;
    this.paper = { ...this.paper, pages: change(setup) };
    this.pageCountCache = null;
    this.sceneDirty = true;
    this.requestFrame();
    this.persist('meta');
    this.request('paper');
  }

  /** The headers list, one entry per page, with new pages dated today. */
  private headersFor(setup: PageSetup, count: number): PageHeader[] {
    const list = (setup.headers ?? []).slice(0, Math.max(count, setup.headers?.length ?? 0));
    while (list.length < count) list.push({ date: headerDate() });
    return list;
  }

  /** Swap two pages' writing (and headers), as one step to undo. */
  movePage(from: number, to: number): void {
    const setup = this.pages();
    if (!setup || from === to) return;
    const count = this.pageTotal(setup);
    if (from < 0 || to < 0 || from >= count || to >= count) return;
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const a = this.onPage(setup, from);
    const b = this.onPage(setup, to);
    const patches: Patch[] = [];
    this.shift(a, (to - from) * dx, (to - from) * dy, patches);
    this.shift(b, (from - to) * dx, (from - to) * dy, patches);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      [headers[from], headers[to]] = [headers[to], headers[from]];
      return { ...s, headers };
    });
    this.lastEvent = `page ${from + 1} ↔ ${to + 1}`;
    this.commit(patches);
  }

  /** A copy of a page's writing on a new page straight after it. */
  duplicatePage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const patches: Patch[] = [];
    // Make room: everything after moves on a page.
    for (let j = count - 1; j > i; j--) this.shift(this.onPage(setup, j), dx, dy, patches);
    const tables = new Map<string, string>();
    const source = this.onPage(setup, i);
    for (const el of source) if (el.type === 'table') tables.set(el.id, newId());
    const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    for (const el of source) {
      const copy = { ...transformElement(el, move), id: tables.get(el.id) ?? newId() };
      if (copy.type === 'stroke' && copy.anchor) {
        const t = tables.get(copy.anchor.table);
        if (t) copy.anchor = { ...copy.anchor, table: t };
      }
      patches.push(this.scene.add(copy));
    }
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      headers.splice(i + 1, 0, { ...headers[i] });
      return { ...s, headers, minPages: Math.max(s.minPages, count + 1) };
    });
    this.commit(patches);
  }

  /** Remove a page and what is on it; the pages after it move up. */
  deletePage(i: number): void {
    const setup = this.pages();
    if (!setup) return;
    const count = this.pageTotal(setup);
    if (count <= 1 || i < 0 || i >= count) return;
    this.commitEditing();
    this.select([]);
    const { dx, dy } = pagePitch(setup);
    const patches: Patch[] = [];
    for (const el of this.onPage(setup, i)) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    for (let j = i + 1; j < count; j++) this.shift(this.onPage(setup, j), -dx, -dy, patches);
    this.updateSetup((s) => {
      const headers = this.headersFor(s, count);
      headers.splice(i, 1);
      return { ...s, headers, minPages: Math.max(1, Math.min(s.minPages, count - 1)) };
    });
    if (patches.length) this.commit(patches);
    else this.afterDocChange();
  }

  /** The rectangle of each page, in world units, for the page strip and exports. */
  pageRects(): Bounds[] {
    const setup = this.pages();
    if (!setup) return [];
    return Array.from({ length: this.pageTotal(setup) }, (_, i) => pageRect(setup, i));
  }

  /** What is drawn on one page, for its thumbnail. */
  pageElements(i: number): SceneElement[] {
    const setup = this.pages();
    if (!setup) return [];
    const r = pageRect(setup, i);
    return this.scene.elements.filter((el) => {
      const b = boundsOf(el);
      return b.maxX > r.minX && b.minX < r.maxX && b.maxY > r.minY && b.minY < r.maxY;
    });
  }

  // ── Fingers in pen mode, and pasting ──────────────────────────────────────

  /** A finger lands in pen mode: does it take hold of the selection? */
  private fingerGrab(x: number, y: number): boolean {
    if (!this.frame || this.selection.length === 0 || this.editing) return false;
    if (this.state.selection?.locked) return false;
    return handleAt(this.frame, this.camera, x, y, { sides: this.sideHandles() }) !== null;
  }

  private releaseFinger(): void {
    if (!this.fingerHeld) return;
    this.fingerHeld = false;
    const held = this.heldTool;
    this.heldTool = null;
    if (held) this.tool = held;
  }

  private clearFingerHold(): void {
    if (!this.fingerHold) return;
    clearTimeout(this.fingerHold.timer);
    this.fingerHold = null;
  }

  /** A finger held still in pen mode: select what is under it, or offer Paste on paper. */
  private onFingerHold(id: number): void {
    const hold = this.fingerHold;
    this.fingerHold = null;
    if (!hold || hold.id !== id || !this.downIds.has(id) || this.downIds.size !== 1) return;
    // The finger is taken from the page: lifting it is not a tap, and it no longer pans.
    this.arbiter.cancel(id, performance.now());
    const w = screenToWorld(this.camera, hold.x, hold.y);
    const hit = this.topmostAt(w.x, w.y);
    if (hit && !hit.locked) {
      this.lastEvent = 'finger hold';
      if (hit.type === 'table') {
        const cell = cellAt(hit, layoutTable(hit, canvasMeasure), w.x, w.y);
        if (cell) this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
      }
      this.select([hit.id]);
      this.openMenu(hold.x, hold.y);
      return;
    }
    this.openMenu(hold.x, hold.y);
  }

  /** Ask for the context menu at a screen point: for the selection, or for the paper. */
  private openMenu(x: number, y: number): void {
    this.lastEvent = 'menu';
    this.pasteAt = { x, y };
    this.menuOnObject = this.selection.length > 0;
    this.request('context-menu');
  }

  private closePasteMenu(): void {
    this.pasteArmed = false;
    if (!this.pasteAt) return;
    this.pasteAt = null;
    this.request('context-menu');
  }

  /** The menu was put away by the page around it. */
  dismissPasteMenu(): void {
    this.pasteArmed = false;
    this.pasteAt = null;
  }

  /** Where the menu was asked for (screen px) and whether it is about the selection. */
  menuPoint(): { x: number; y: number; onObject: boolean } | null {
    return this.pasteAt ? { ...this.pasteAt, onObject: this.menuOnObject } : null;
  }

  /** Where the menu was asked for, on screen: things pasted from it land there. */
  pastePoint(): { x: number; y: number } | null {
    return this.pasteAt;
  }

  /**
   * Typed text from the clipboard: a text box with its top-left at a point on screen
   * (or near the top-left of the view), in the text tool's font.
   */
  insertText(text: string, at?: { x: number; y: number }): TextElement | null {
    this.commitEditing();
    const d = this.textDefaults;
    const style = { font: d.font, weight: d.weight };
    const tidy = text
      .replace(/\r\n?/g, '\n')
      .replace(/\t/g, '    ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!tidy) return null;
    // Long lines are wrapped to fit the screen; the text box keeps those line breaks.
    const margin = 16;
    const clean = wrapText(tidy, Math.max(160, this.width - margin * 2), d.fontSize, canvasMeasure, style).join('\n');
    const box = measureTextBox(clean, d.fontSize, canvasMeasure, style);
    const zoom = this.camera.zoom;
    const wanted = at ?? { x: Math.min(this.width * 0.06, 24), y: this.height * 0.18 };
    // Kept on screen: a paste near the right edge moves left so its lines can be read.
    const point = {
      x: Math.max(margin, Math.min(wanted.x, this.width - margin - box.w)),
      y: Math.max(margin, Math.min(wanted.y, this.height - margin - box.h)),
    };
    const w = screenToWorld(this.camera, point.x, point.y);
    const el: TextElement = {
      id: newId(),
      type: 'text',
      cx: w.x + box.w / zoom / 2,
      cy: w.y + box.h / zoom / 2,
      w: box.w / zoom,
      h: box.h / zoom,
      rotation: 0,
      text: clean,
      color: this.tool.type === 'pen' ? this.tool.color : d.color,
      fontSize: Math.round((d.fontSize / zoom) * 100) / 100 || d.fontSize,
      font: d.font,
      weight: d.weight,
    };
    const fitted = this.fitOnPage([{ ...el, ...this.textBoxSize(el) }])[0] as TextElement;
    this.lastEvent = 'pasted text';
    this.commit([this.scene.add(fitted)]);
    this.select([fitted.id]);
    return fitted;
  }

  /** A text box's size for its text, its top-left kept. */
  private textBoxSize(el: TextElement): Pick<TextElement, 'w' | 'h' | 'cx' | 'cy'> {
    const box = layoutText(el, canvasMeasure);
    const left = el.cx - el.w / 2;
    const top = el.cy - el.h / 2;
    return { w: box.w, h: box.h, cx: left + box.w / 2, cy: top + box.h / 2 };
  }

  /** A text box re-measured after a change, its (turned) top-left corner kept where `was` had it. */
  private refitText(next: TextElement, was: TextElement): TextElement {
    const box = layoutText(next, canvasMeasure);
    const [left, top] = boxCorners(was)[0];
    const cos = Math.cos(was.rotation);
    const sin = Math.sin(was.rotation);
    return {
      ...next,
      w: box.w,
      h: box.h,
      cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
      cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
    };
  }

  private topmostAt(x: number, y: number): SceneElement | null {
    const tol = 10 / this.camera.zoom;
    const els = this.scene.elements;
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      if (el.type === 'frame') {
        if (hitFrame(el, x, y, tol, this.camera.zoom)) return el;
        continue;
      }
      if (hitElement(el, x, y, tol)) return el;
    }
    return null;
  }

  // ── Shapes ────────────────────────────────────────────────────────────────

  private makeShape(
    kind: ShapeElement['kind'],
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    color: string,
    size: number,
    /** Shift: a square or circle, or a line in 15° steps. */
    constrain = false,
  ): ShapeElement {
    const base = { id: newId(), type: 'shape' as const, kind, color, size };
    if (kind === 'line' || kind === 'arrow') {
      const length = Math.hypot(x1 - x0, y1 - y0);
      const raw = Math.atan2(y1 - y0, x1 - x0);
      const angle = length > 0 ? (constrain ? stepAngle(raw) : snapAngle(raw)) : 0;
      // Snapping the angle swings the far end; the start stays where the finger landed.
      return {
        ...base,
        cx: x0 + (Math.cos(angle) * length) / 2,
        cy: y0 + (Math.sin(angle) * length) / 2,
        w: length,
        h: 0,
        rotation: angle,
      };
    }
    if (constrain) {
      const side = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      x1 = x0 + Math.sign(x1 - x0 || 1) * side;
      y1 = y0 + Math.sign(y1 - y0 || 1) * side;
    }
    return {
      ...base,
      cx: (x0 + x1) / 2,
      cy: (y0 + y1) / 2,
      w: Math.abs(x1 - x0),
      h: Math.abs(y1 - y0),
      rotation: 0,
    };
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  private tapSelect(x: number, y: number, t: number): void {
    // Shift-clicking was dealt with as the mouse went down.
    if (this.downKind === 'mouse' && this.keys.shift) return;
    if (this.ghostAt(x, y)) return this.addPage();
    const header = this.headerAt(x, y);
    if (header !== null && !this.topmostAt(x, y)) {
      this.headerEdit = header;
      this.request('header-edit');
      return;
    }
    const hit = this.topmostAt(x, y);
    if (!hit) {
      this.lastEvent = 'deselect';
      this.select([]);
      // A double click on empty paper with Select starts a text box there, as in Excalidraw.
      const s = worldToScreen(this.camera, x, y);
      const c = this.lastEmptyClick;
      const again =
        this.downKind === 'mouse' &&
        this.tool.type === 'lasso' &&
        t - c.t < DOUBLE_TAP_MS &&
        Math.hypot(s.x - c.x, s.y - c.y) < 12;
      this.lastEmptyClick = { x: s.x, y: s.y, t: again ? 0 : t };
      if (again && this.onAPage(x, y)) this.quickText(s.x, s.y);
      return;
    }
    const again = this.lastTap.id === hit.id && t - this.lastTap.t < DOUBLE_TAP_MS;
    this.lastTap = { id: hit.id, t };
    this.lastEvent = 'select';
    if (hit.type === 'table') {
      const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
      if (cell) this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
    }
    if (again && hit.type === 'frame' && !hit.locked) {
      this.select([hit.id]);
      this.frameToName = hit.id;
      this.request('frame-name');
      return;
    }
    const outer = outerGroupOf(hit);
    if (again && outer && outer !== this.enteredGroup) {
      // A second tap on a group steps into it: its members are picked one at a time.
      this.select(this.pickIds(hit));
      this.enteredGroup = outer;
      this.select([hit.id]);
      this.lastEvent = 'into the group';
      return;
    }
    this.select(this.pickIds(hit));
    if (again && !hit.locked && (hit.type === 'text' || hit.type === 'sticky')) {
      this.startEditing(hit, false);
    } else if (again && !hit.locked && hit.type === 'table' && this.activeCell) {
      this.startEditing(hit, false, [this.activeCell.row, this.activeCell.col]);
    }
  }

  private lassoSelect(loop: number[]): void {
    const ids = this.scene.elements.filter((el) => !el.locked && lassoHits(el, loop)).map((el) => el.id);
    this.lastEvent = `lasso (${ids.length})`;
    this.select(expandToGroups(ids, this.scene.elements, this.enteredGroup));
  }

  private transformTo(x: number, y: number): void {
    const t = this.transforming;
    if (!t) return;
    const o = t.frame0;
    let sim: Similarity;
    if (t.mode === 'move') {
      let dx = x - t.startX;
      let dy = y - t.startY;
      this.guides = [];
      if (t.snap && t.bounds0 && !this.keys.ctrl) {
        const b = t.bounds0;
        const snapped = snapBox(
          { minX: b.minX + dx, minY: b.minY + dy, maxX: b.maxX + dx, maxY: b.maxY + dy },
          t.snap,
          SNAP_PX / this.camera.zoom,
        );
        dx += snapped.dx;
        dy += snapped.dy;
        this.guides = snapped.guides;
      }
      sim = { ox: 0, oy: 0, scale: 1, rotation: 0, dx, dy };
    } else if (t.mode === 'rotate') {
      const turned = Math.atan2(y - o.cy, x - o.cx) - Math.atan2(t.startY - o.cy, t.startX - o.cx);
      const angle = this.keys.shift ? stepAngle(o.rotation + turned) : snapAngle(o.rotation + turned);
      sim = { ox: o.cx, oy: o.cy, scale: 1, rotation: angle - o.rotation, dx: 0, dy: 0 };
    } else {
      const one = t.originals.length === 1 ? t.originals[0] : null;
      if (one && one.type !== 'stroke' && stretchable(one)) {
        // A box, note or picture stretches; the press was a little off the handle (the
        // frame is padded), so that offset is kept. Pictures keep their shape unless Shift.
        const grab = handlePoint(o, t.mode);
        const keep = one.type === 'image' ? !this.keys.shift : this.keys.shift;
        let hx = x - (t.startX - grab.x);
        let hy = y - (t.startY - grab.y);
        this.guides = [];
        if (t.snap && o.rotation === 0 && !this.keys.ctrl) {
          const [ax, ay] = HANDLE_DIR[t.mode];
          const p = snapPoint(hx, hy, t.snap, SNAP_PX / this.camera.zoom, { x: ax !== 0, y: ay !== 0 });
          hx = p.x;
          hy = p.y;
          this.guides = p.guides;
        }
        const nb = resizeBox(o, t.mode, hx, hy, { keepAspect: keep, fromCentre: this.keys.alt });
        const next =
          one.type === 'sticky'
            ? { ...one, scale: stickyScale(one), cx: nb.cx, cy: nb.cy, w: nb.w, h: nb.h }
            : { ...one, cx: nb.cx, cy: nb.cy, w: nb.w, h: nb.h };
        this.scene.replace(t.current[0], next);
        t.current[0] = next;
        t.changed = true;
        this.frame = nb;
        this.sceneDirty = true;
        this.liveDirty = true;
        this.requestFrame();
        return;
      }
      if (one && one.type === 'text' && (t.mode === 'e' || t.mode === 'w')) {
        // A text box's side sets the width its text wraps in; it grows down as it wraps.
        const grab = handlePoint(o, t.mode);
        const nb = resizeBox(o, t.mode, x - (t.startX - grab.x), y - (t.startY - grab.y), {
          keepAspect: false,
          fromCentre: this.keys.alt,
        });
        const width = Math.max(one.fontSize * 1.5, nb.w);
        const lay = layoutText({ ...one, width }, canvasMeasure);
        const down = (lay.h - o.h) / 2;
        const next: TextElement = {
          ...one,
          width,
          w: lay.w,
          h: lay.h,
          cx: nb.cx - Math.sin(o.rotation) * down,
          cy: nb.cy + Math.cos(o.rotation) * down,
        };
        this.scene.replace(t.current[0], next);
        t.current[0] = next;
        t.changed = true;
        this.frame = { cx: next.cx, cy: next.cy, w: next.w, h: next.h, rotation: next.rotation };
        this.sceneDirty = true;
        this.liveDirty = true;
        this.requestFrame();
        return;
      }
      // Everything else scales evenly from a corner, about the opposite one (Alt: the middle).
      if (!isCorner(t.mode)) return;
      const k = cornerScale(o, t.mode, { x: t.startX, y: t.startY }, { x, y }, this.keys.alt);
      sim = { ox: k.ox, oy: k.oy, scale: k.scale, rotation: 0, dx: 0, dy: 0 };
    }

    t.originals.forEach((original, i) => {
      const next = transformElement(original, sim);
      this.scene.replace(t.current[i], next);
      t.current[i] = next;
    });
    t.changed = true;
    this.frame = transformBox(o, sim);
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
  }

  // ── Text and sticky notes ─────────────────────────────────────────────────

  /** With the text or note tool: tap one to edit it, tap empty paper to add a new one. */
  private placeOrEdit(x: number, y: number): void {
    const tool = this.tool;
    if (tool.type === 'table') {
      // A table tapped is typed in; empty paper gets a new one, typed into at once.
      const hit = this.topmostAt(x, y);
      if (hit && hit.type === 'table' && !hit.locked) {
        const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
        this.activeCell = cell ? { id: hit.id, row: cell[0], col: cell[1] } : this.activeCell;
        this.select([hit.id]);
        this.request('use-lasso');
        this.startEditing(hit, false, cell ?? [0, 0]);
        return;
      }
      const at = worldToScreen(this.camera, x, y);
      const t = this.insertTable(emptyTable(tool.rows, tool.cols), at);
      if (t) this.startEditing(t, false, [0, 0]);
      return;
    }
    if (tool.type !== 'text' && tool.type !== 'sticky') return;

    const hit = this.topmostAt(x, y);
    if (hit && hit.type === tool.type && !hit.locked) {
      this.startEditing(hit, false);
      return;
    }
    if (hit && hit.type === 'table' && !hit.locked && tool.type === 'text') {
      const cell = cellAt(hit, layoutTable(hit, canvasMeasure), x, y);
      if (cell) {
        this.activeCell = { id: hit.id, row: cell[0], col: cell[1] };
        this.startEditing(hit, false, cell);
        return;
      }
    }

    let el: TextElement | StickyElement;
    if (tool.type === 'sticky') {
      const size = STICKY_PRESETS[tool.size ?? 'M'];
      el = {
        id: newId(),
        type: 'sticky',
        cx: x,
        cy: y,
        w: size.w,
        h: size.h,
        rotation: 0,
        text: '',
        color: tool.color,
        font: tool.font,
        scale: 1,
        ...(tool.weight && tool.weight !== 450 ? { weight: tool.weight } : {}),
        ...(tool.align && tool.align !== 'left' ? { align: tool.align } : {}),
        ...(tool.fontSize ? { fontSize: tool.fontSize } : {}),
      };
    } else {
      const box = measureTextBox('', tool.fontSize, canvasMeasure, { font: tool.font, weight: tool.weight });
      const at = this.textSpot(x, y, tool.fontSize);
      el = {
        id: newId(),
        type: 'text',
        cx: at.x + box.w / 2,
        cy: at.y,
        w: box.w,
        h: box.h,
        rotation: 0,
        text: '',
        color: tool.color,
        fontSize: tool.fontSize,
        font: tool.font,
        weight: tool.weight,
        ...(tool.align && tool.align !== 'left' ? { align: tool.align } : {}),
      };
    }
    this.scene.add(el);
    this.startEditing(el, true);
  }

  private startEditing(el: TextElement | StickyElement | TableElement, isNew: boolean, cell?: [number, number]): void {
    this.commitEditing();
    const ta = document.createElement('div');
    const inTable = el.type === 'table' && cell;
    const source = inTable ? el.rows[cell[0]]?.[cell[1]] : el.type === 'table' ? null : el;
    ta.contentEditable = 'true';
    ta.innerHTML = markupOf(source?.text ?? '', source?.marks);
    ta.setAttribute('role', 'textbox');
    ta.setAttribute('aria-multiline', 'true');
    ta.setAttribute('aria-label', inTable ? 'Table cell' : el.type === 'sticky' ? 'Sticky note text' : 'Text');
    ta.spellcheck = false;
    ta.autocapitalize = 'sentences';
    Object.assign(ta.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      margin: '0',
      border: '0',
      outline: 'none',
      background: 'transparent',
      resize: 'none',
      overflow: 'hidden',
      boxSizing: 'border-box',
      transformOrigin: '0 0',
      fontFamily: TEXT_FONTS[styleOf(el).font].family,
      fontWeight: String(styleOf(el).weight),
      userSelect: 'text',
      webkitUserSelect: 'text',
      touchAction: 'manipulation',
      whiteSpace: el.type === 'text' && !el.width ? 'pre' : 'pre-wrap',
      textAlign: el.type === 'text' || el.type === 'sticky' ? (el.align ?? 'left') : 'left',
      overflowWrap: 'anywhere',
    });
    ta.addEventListener('input', this.onEditorInput);
    ta.addEventListener('blur', this.onEditorBlur);
    ta.addEventListener('keydown', this.onFieldKey);
    ta.addEventListener('beforeinput', this.onFieldBeforeInput);
    ta.addEventListener('paste', this.onFieldPaste);
    if (inTable) ta.addEventListener('keydown', this.onCellKey);
    this.host.appendChild(ta);
    window.visualViewport?.addEventListener('resize', this.keepEditorVisible);
    window.addEventListener('resize', this.keepEditorVisible);

    this.editing = {
      id: el.id,
      isNew,
      original: isNew ? null : el,
      field: ta,
      cell: inTable ? cell : undefined,
      inkBefore: inTable ? this.tableInk(el.id) : undefined,
    };
    this.syncState();
    this.layoutEditor();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    ta.focus({ preventScroll: true });
    // Styled words stay as tags (<b>, <i>…), which is what the field reads back.
    try {
      document.execCommand('styleWithCSS', false, 'false');
    } catch {
      // Not supported: tags are the default anyway.
    }
    const range = document.createRange();
    range.selectNodeContents(ta);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }

  /** Enter makes a new line in the field (in a table, Shift+Enter does; Enter moves on). */
  private onFieldKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && (!this.editing?.cell || e.shiftKey)) {
      e.preventDefault();
      document.execCommand('insertLineBreak');
      return;
    }
    // Strikethrough has no key of its own in browsers; Ctrl+B, I and U they do themselves.
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'x') {
      e.preventDefault();
      this.formatText('s');
    }
  };

  /** Phone keyboards send a new paragraph without a key press: it becomes a new line. */
  private onFieldBeforeInput = (e: InputEvent): void => {
    if (e.inputType !== 'insertParagraph') return;
    e.preventDefault();
    if (this.editing?.cell) this.nextCell(1, 0);
    else document.execCommand('insertLineBreak');
  };

  /** Pasted text keeps its bold, italic, underline and strikethrough, and nothing else. */
  private onFieldPaste = (e: ClipboardEvent): void => {
    e.preventDefault();
    e.stopPropagation();
    const html = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') ?? '';
    let rich: { text: string; marks: TextMark[] | undefined } = {
      text: plain.replace(/\r\n?/g, '\n'),
      marks: undefined,
    };
    if (html) {
      const read = readMarkup(new DOMParser().parseFromString(html, 'text/html').body);
      if (read.text.trim()) rich = read;
    }
    const text = rich.text.replace(/\n+$/, '');
    if (!text) return;
    document.execCommand('insertHTML', false, markupOf(text, rich.marks).replace(/<br>$/, ''));
  };

  /** Bold, italic, underline or strike the words selected while typing (or what is typed next). */
  formatText(key: MarkKey): void {
    const ed = this.editing;
    if (!ed) return;
    if (document.activeElement !== ed.field) ed.field.focus({ preventScroll: true });
    const command = { b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[key];
    document.execCommand(command);
    this.onEditorInput();
  }

  /** Which styles the words at the caret have, for the formatting bar. */
  formatState(): Record<MarkKey, boolean> {
    const q = (c: string) => {
      try {
        return document.queryCommandState(c);
      } catch {
        return false;
      }
    };
    return { b: q('bold'), i: q('italic'), u: q('underline'), s: q('strikeThrough') };
  }

  private onEditorInput = (): void => {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (ed && el?.type === 'table' && ed.cell) {
      // The row grows or shrinks with its text, and handwriting below moves with it.
      const read = readMarkup(ed.field);
      const typed = setCellText(el, ed.cell[0], ed.cell[1], read.text).table;
      const [r, c] = ed.cell;
      typed.rows[r][c] = { ...typed.rows[r][c], marks: read.marks };
      if (!read.marks) delete typed.rows[r][c].marks;
      const next = this.fitTable(typed);
      this.applyTable(el, next);
      this.layoutEditor();
      this.keepEditorVisible();
      this.sceneDirty = true;
      this.requestFrame();
      return;
    }
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const { text, marks } = readMarkup(ed.field);

    let next: TextElement | StickyElement;
    if (el.type === 'text') {
      // The box grows down and to the right; its top-left corner stays put.
      const box = layoutText({ ...el, text, marks }, canvasMeasure);
      const [left, top] = boxCorners(el)[0];
      const cos = Math.cos(el.rotation);
      const sin = Math.sin(el.rotation);
      next = {
        ...el,
        text,
        marks,
        w: box.w,
        h: box.h,
        cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
        cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
      };
    } else {
      next = { ...el, text, marks };
    }
    if (!marks) delete next.marks;
    this.scene.replace(el, next);
    this.layoutEditor();
    this.keepEditorVisible();
    this.sceneDirty = true;
    this.requestFrame();
  };

  private onEditorBlur = (): void => {
    this.commitEditing();
  };

  /** Keep the text field sitting exactly over its element as the view moves and the text grows. */
  private layoutEditor(): void {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (ed && el?.type === 'table' && ed.cell) {
      const s = ed.field.style;
      const cam = this.camera;
      const L = layoutTable(el, canvasMeasure);
      const [r, c] = ed.cell;
      const rect = cellRect(L, r, c);
      const style = cellStyle(el, r, c);
      s.width = `${rect.w}px`;
      s.height = `${rect.h}px`;
      s.padding = `${L.pad}px`;
      s.fontSize = `${drawnSize(el.fontSize, style)}px`;
      s.lineHeight = `${el.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = resolveColor(el.color, isDarkColor(this.paper.color));
      s.caretColor = s.color;
      s.background = isDarkColor(this.paper.color) ? 'rgba(255,255,255,0.06)' : 'rgba(20,22,34,0.04)';
      const [left, top] = toWorld(el, rect.x, rect.y);
      const sx = (left - cam.x) * cam.zoom;
      const sy = (top - cam.y) * cam.zoom;
      s.transform = `translate(${sx}px, ${sy}px) rotate(${el.rotation}rad) scale(${cam.zoom})`;
      return;
    }
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const s = ed.field.style;
    const cam = this.camera;
    const dark = isDarkColor(this.paper.color);

    if (el.type === 'sticky') {
      const style = styleOf(el);
      const fit = fitSticky(el.text, el.w, el.h, canvasMeasure, style, {
        scale: stickyScale(el),
        fontSize: el.fontSize,
      });
      s.width = `${el.w}px`;
      s.height = `${el.h}px`;
      s.padding = `${fit.pad}px`;
      s.fontSize = `${drawnSize(fit.fontSize, style)}px`;
      s.lineHeight = `${fit.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = stickyInk(el.color);
      s.caretColor = s.color;
      s.textAlign = el.align ?? 'left';
    } else {
      // A little spare width so the caret never forces a wrap (unless it wraps by design).
      s.width = el.width ? `${el.w}px` : `${el.w + el.fontSize}px`;
      s.textAlign = el.align ?? 'left';
      s.height = `${el.h}px`;
      s.padding = '0';
      const style = styleOf(el);
      s.fontSize = `${drawnSize(el.fontSize, style)}px`;
      s.lineHeight = `${el.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = resolveColor(el.color, dark);
      s.caretColor = s.color;
    }
    const [left, top] = boxCorners(el)[0];
    const sx = (left - cam.x) * cam.zoom;
    const sy = (top - cam.y) * cam.zoom;
    s.transform = `translate(${sx}px, ${sy}px) rotate(${el.rotation}rad) scale(${cam.zoom})`;
  }

  /** Finish typing: keep the result as one undoable step, or drop an empty text box. */
  /**
   * The on-screen keyboard covers the bottom of the screen: move the page up just enough
   * that the box being typed in sits above it.
   */
  private keepEditorVisible = (): void => {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky' && el.type !== 'table')) return;
    const vv = window.visualViewport;
    const hostTop = this.host.getBoundingClientRect().top;
    // The bottom of what can be seen, in the canvas's own pixels.
    const visible = (vv ? vv.offsetTop + vv.height : window.innerHeight) - hostTop;
    let bottom = -Infinity;
    for (const [, y] of this.editorCorners(el, ed.cell))
      bottom = Math.max(bottom, (y - this.camera.y) * this.camera.zoom);
    const margin = 24;
    const over = bottom + margin - visible;
    if (over <= 0) return;
    const before = this.keyboardPan?.before ?? this.camera;
    const after = { ...this.camera, y: this.camera.y + over / this.camera.zoom };
    this.setCamera(after);
    this.keyboardPan = { before, after };
  };

  private commitEditing(): void {
    const ed = this.editing;
    if (!ed) return;
    this.editing = null;
    queueMicrotask(() => this.syncState());
    window.visualViewport?.removeEventListener('resize', this.keepEditorVisible);
    window.removeEventListener('resize', this.keepEditorVisible);
    // The page moved only for the keyboard: put it back, unless the person moved it since.
    const pan = this.keyboardPan;
    this.keyboardPan = null;
    if (pan && this.camera.x === pan.after.x && this.camera.y === pan.after.y && this.camera.zoom === pan.after.zoom) {
      this.animateTo(pan.before, 260);
    }
    ed.field.removeEventListener('blur', this.onEditorBlur);
    ed.field.removeEventListener('input', this.onEditorInput);
    ed.field.removeEventListener('keydown', this.onCellKey);
    ed.field.removeEventListener('keydown', this.onFieldKey);
    ed.field.removeEventListener('beforeinput', this.onFieldBeforeInput);
    ed.field.removeEventListener('paste', this.onFieldPaste);
    ed.field.remove();

    const table = this.scene.byId(ed.id);
    if (table?.type === 'table' && ed.original?.type === 'table') {
      // One undo step for the cell, with any handwriting its row moved.
      if (table !== ed.original) this.commit(this.tablePatches(ed.original, table, ed.inkBefore ?? []), true);
      this.lastEvent = 'cell';
      this.refreshFrame();
      this.afterDocChange();
      return;
    }

    let el = this.scene.byId(ed.id);
    if (el && (el.type === 'text' || el.type === 'sticky')) {
      // A text box typed past the page's edge comes back onto it.
      const fitted = this.fitOnPage([el])[0];
      if (fitted !== el) {
        this.scene.replace(el, fitted);
        el = fitted;
      }
    }
    if (el && (el.type === 'text' || el.type === 'sticky')) {
      const emptyText = el.type === 'text' && el.text.trim() === '';
      if (ed.isNew) {
        if (emptyText) {
          this.scene.remove(el);
        } else {
          this.history.commit([{ op: 'add', el, index: this.scene.elements.indexOf(el) }]);
        }
      } else if (ed.original) {
        if (emptyText) {
          this.scene.replace(el, ed.original);
          const removed = this.scene.remove(ed.original);
          if (removed) this.history.commit([removed]);
        } else if (
          ed.original.type !== 'table' &&
          (el.text !== ed.original.text || JSON.stringify(el.marks) !== JSON.stringify(ed.original.marks))
        ) {
          this.history.commit([{ op: 'update', before: ed.original, after: el }]);
        }
      }
    }
    this.lastEvent = 'text';
    if (ed.isNew && el && this.scene.byId(el.id)) this.selection = [el.id];
    this.refreshFrame();
    this.afterDocChange();
    if (ed.isNew) this.request('placed');
  }

  // ── Tables ────────────────────────────────────────────────────────────────

  /**
   * Put a table in the view, sized to its contents and selected, ready for the row and
   * column buttons. Very wide tables are narrowed to about one and a half screens.
   */
  insertTable(data: TableData, at?: { x: number; y: number }): TableElement | null {
    this.commitEditing();
    if (!data.rows.length) return null;
    const zoom = this.camera.zoom;
    const fontSize = Math.round((15 / zoom) * 100) / 100;
    const cols = Math.max(1, ...data.rows.map((r) => r.length));
    const rows = data.rows.map((r) => Array.from({ length: cols }, (_, c) => r[c] ?? { text: '' }));
    const pad = fontSize * CELL_PAD;
    const style = { font: 'sans' as const, weight: 450 };
    const widths = Array.from({ length: cols }, (_, c) => {
      let widest = 0;
      for (const row of rows.slice(0, 80)) {
        const cell = row[c];
        if (!cell?.text || (cell.span && cell.span[1] > 1)) continue;
        const weight = cell.bold || (data.header && row === rows[0]) ? 650 : 450;
        for (const line of cell.text.split('\n')) {
          widest = Math.max(widest, canvasMeasure(line, fontSize, { ...style, weight }));
        }
      }
      // An empty column (a new table) gets room to write in.
      if (widest === 0) return 110 / zoom;
      return Math.min(320 / zoom, Math.max(60 / zoom, widest + pad * 2 + 2 / zoom));
    });
    const viewW = this.width / zoom;
    const viewH = this.height / zoom;
    // On pages, a table starts at the margin and spans the writing width.
    const setup = this.pages();
    const corner0 = at
      ? screenToWorld(this.camera, at.x, at.y)
      : { x: this.camera.x + viewW / 2, y: this.camera.y + viewH * 0.14 };
    const pageI = setup
      ? pageOf(setup, this.pageTotal(setup), { minX: corner0.x, minY: corner0.y, maxX: corner0.x, maxY: corner0.y })
      : 0;
    const pageBox = setup ? pageRect(setup, pageI) : null;
    const across = setup && pageBox ? pageBox.maxX - pageBox.minX - writingLeft(setup) - 12 * (96 / 25.4) : 0;
    if (setup && widths.every((w0) => w0 === 110 / zoom)) widths.fill(across / cols);
    // Fit the screen where it can: wide columns give way (their text wraps), narrow
    // ones keep their size. Tables too wide even then run off to the right.
    const target = setup ? across : Math.max(viewW - 48 / zoom, cols * (72 / zoom));
    let fitted = widths.slice();
    for (let pass = 0; pass < 8; pass++) {
      const total = fitted.reduce((a, b) => a + b, 0);
      if (total <= target) break;
      const floor = 72 / zoom;
      const wide = fitted.reduce((n, w) => n + (w > floor ? w - floor : 0), 0);
      if (wide <= 0) break;
      const k = Math.max(0, 1 - (total - target) / wide);
      fitted = fitted.map((w) => (w > floor ? floor + (w - floor) * k : w));
    }
    const colWidths = fitted.map((w) => Math.round(w * 100) / 100);
    const w = colWidths.reduce((a, b) => a + b, 0);
    const corner = at ? screenToWorld(this.camera, at.x, at.y) : null;
    const left =
      setup && pageBox
        ? pageBox.minX + writingLeft(setup)
        : corner
          ? corner.x
          : this.camera.x + Math.min(viewW * 0.06, 24 / zoom);
    const top = corner ? corner.y : this.camera.y + viewH * 0.14;
    const draft: TableElement = {
      id: newId(),
      type: 'table',
      cx: left + w / 2,
      cy: top,
      w,
      h: 0,
      rotation: 0,
      rows,
      colWidths,
      header: data.header,
      fontSize,
      color: AUTO_INK,
      fill: 'card',
    };
    const el = this.fitOnPage([this.fitTable(draft)])[0] as TableElement;
    this.lastEvent = `table ${rows.length}×${cols}`;
    this.commit([this.scene.add(el)]);
    this.activeCell = { id: el.id, row: 0, col: 0 };
    this.select([el.id]);
    this.request('created');
    return el;
  }

  /** The one table selected, for copying or saving it. */
  selectedTable(): TableElement | null {
    const els = this.selected();
    return els.length === 1 && els[0].type === 'table' ? els[0] : null;
  }

  /** Add or remove a row or column next to the cell last tapped, or switch the header. */
  tableAction(action: TableAction): void {
    this.commitEditing();
    const t = this.selectedTable();
    if (!t || t.locked) return;
    const { row, col } = this.cellOf(t);
    let change: TableChange;
    let next = { row, col };
    switch (action) {
      case 'row-above':
        change = insertRow(t, row);
        break;
      case 'row-below':
        change = insertRow(t, row + 1);
        next = { row: row + 1, col };
        break;
      case 'col-left':
        change = insertCol(t, col);
        break;
      case 'col-right':
        change = insertCol(t, col + 1);
        next = { row, col: col + 1 };
        break;
      case 'delete-row':
        change = deleteRow(t, row);
        next = { row: Math.max(0, Math.min(row, change.table.rows.length - 1)), col };
        break;
      case 'delete-col':
        change = deleteCol(t, col);
        next = { row, col: Math.max(0, Math.min(col, change.table.colWidths.length - 1)) };
        break;
      case 'header':
        change = toggleHeader(t);
        break;
    }
    const after = this.fitTable(change.table);
    const patches: Patch[] = [this.scene.replace(t, after)!, ...this.moveTableInk(t, after, change)];
    this.lastEvent = `table: ${action}`;
    this.activeCell = { id: t.id, ...next };
    this.commit(patches);
    this.refreshFrame();
  }

  /**
   * Type in the next cell: down a row (dr = 1) or across (dc = ±1, wrapping to the next
   * row). Tab past the last cell adds a row. With nothing being typed, starts on the cell
   * last tapped.
   */
  nextCell(dr: number, dc: number): void {
    const ed = this.editing;
    const t = (ed && this.scene.byId(ed.id)) ?? this.selectedTable();
    if (!t || t.type !== 'table' || t.locked) return;
    if (!ed?.cell) {
      const { row, col } = this.cellOf(t);
      this.startEditing(t, false, [row, col]);
      return;
    }
    let [r, c] = ed.cell;
    this.commitEditing();
    let table = this.scene.byId(t.id) as TableElement;
    const cols = table.colWidths.length;
    if (dc) {
      c += dc;
      if (c >= cols) {
        c = 0;
        r++;
      } else if (c < 0) {
        c = cols - 1;
        r = Math.max(0, r - 1);
      }
    } else {
      r += dr;
    }
    if (r >= table.rows.length) {
      if (!dc) return;
      // Tab past the end: a new row to carry on in.
      const grown = this.fitTable(insertRow(table, table.rows.length).table);
      this.commit([this.scene.replace(table, grown)!]);
      table = grown;
    }
    this.activeCell = { id: table.id, row: r, col: c };
    this.startEditing(table, false, [r, c]);
  }

  private onCellKey = (e: KeyboardEvent): void => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this.nextCell(1, 0);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      this.nextCell(0, e.shiftKey ? -1 : 1);
    } else if (e.key === 'Escape') {
      this.editing?.field.blur();
    }
  };

  /** The cell last tapped in this table, kept inside it. */
  private cellOf(t: TableElement): { row: number; col: number } {
    const a = this.activeCell?.id === t.id ? this.activeCell : { row: 0, col: 0 };
    return {
      row: Math.max(0, Math.min(a.row, t.rows.length - 1)),
      col: Math.max(0, Math.min(a.col, t.colWidths.length - 1)),
    };
  }

  private tableInfo(els: SceneElement[]): SelectionInfo['table'] {
    if (els.length !== 1 || els[0].type !== 'table') return null;
    const t = els[0];
    const { row, col } = this.cellOf(t);
    const typing = this.editing?.id === t.id && !!this.editing.cell;
    return {
      rows: t.rows.length,
      cols: t.colWidths.length,
      header: t.header,
      row,
      col,
      fill: t.fill ?? 'card',
      typing,
    };
  }

  /** A table resized to its contents, its top-left corner where it was. */
  private fitTable(t: TableElement): TableElement {
    const L = layoutTable(t, canvasMeasure);
    const [left, top] = toWorld(t, 0, 0);
    const w = L.width;
    const h = L.height;
    const cos = Math.cos(t.rotation);
    const sin = Math.sin(t.rotation);
    return { ...t, w, h, cx: left + (w / 2) * cos - (h / 2) * sin, cy: top + (w / 2) * sin + (h / 2) * cos };
  }

  /** Handwriting written in a table. */
  private tableInk(id: string): StrokeElement[] {
    return this.scene.elements.filter((el): el is StrokeElement => el.type === 'stroke' && el.anchor?.table === id);
  }

  /** These elements, plus the handwriting in any table among them. */
  private withTableInk(els: SceneElement[]): SceneElement[] {
    const ids = new Set(els.map((el) => el.id));
    const out = els.slice();
    for (const el of els) {
      if (el.type !== 'table') continue;
      for (const ink of this.tableInk(el.id)) if (!ids.has(ink.id)) out.push(ink);
    }
    return out;
  }

  /** The table changed (live, no undo step): its handwriting follows its cells. */
  private applyTable(before: TableElement, after: TableElement): void {
    this.scene.replace(before, after);
    this.moveTableInk(before, after);
  }

  /**
   * Move a table's handwriting to where its cells now are. `change` says where old rows
   * and columns went; ink in a deleted one is deleted. Returns the patches for undo.
   */
  private moveTableInk(before: TableElement, after: TableElement, change?: TableChange): Patch[] {
    const L0 = layoutTable(before, canvasMeasure);
    const L1 = layoutTable(after, canvasMeasure);
    const patches: Patch[] = [];
    for (const ink of this.tableInk(before.id)) {
      const a = ink.anchor!;
      const r = change ? change.row(a.row) : a.row;
      const c = change ? change.col(a.col) : a.col;
      if (r === null || c === null || r >= after.rows.length || c >= after.colWidths.length) {
        const removed = this.scene.remove(ink);
        if (removed) patches.push(removed);
        continue;
      }
      const o0 = cellRect(L0, Math.min(a.row, before.rows.length - 1), Math.min(a.col, before.colWidths.length - 1));
      const o1 = cellRect(L1, r, c);
      const [x0, y0] = toWorld(before, o0.x, o0.y);
      const [x1, y1] = toWorld(after, o1.x, o1.y);
      const dx = x1 - x0;
      const dy = y1 - y0;
      if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 && r === a.row && c === a.col) continue;
      const points = ink.points.slice();
      for (let i = 0; i < points.length; i += 3) {
        points[i] = Math.round((points[i] + dx) * 100) / 100;
        points[i + 1] = Math.round((points[i + 1] + dy) * 100) / 100;
      }
      const moved: StrokeElement = { ...ink, points, anchor: { table: after.id, row: r, col: c } };
      const p = this.scene.replace(ink, moved);
      if (p) patches.push(p);
    }
    return patches;
  }

  /** Undo patches for a table edit done live: the table, and the handwriting it moved. */
  private tablePatches(original: TableElement, current: TableElement, inkBefore: StrokeElement[]): Patch[] {
    const patches: Patch[] = [{ op: 'update', before: original, after: current }];
    for (const ink of inkBefore) {
      const now = this.scene.byId(ink.id);
      if (now && now !== ink) patches.push({ op: 'update', before: ink, after: now });
    }
    return patches;
  }

  /** How tall each row's handwriting needs the row to be. */
  private inkRows(t: TableElement): number[] {
    const L = layoutTable({ ...t, inkRows: undefined }, canvasMeasure);
    const rows = new Array<number>(t.rows.length).fill(0);
    for (const ink of this.tableInk(t.id)) {
      const r = ink.anchor!.row;
      if (r >= rows.length) continue;
      let bottom = -Infinity;
      for (let i = 0; i < ink.points.length; i += 3) {
        bottom = Math.max(bottom, toLocal(t, ink.points[i], ink.points[i + 1])[1]);
      }
      rows[r] = Math.max(rows[r], bottom - L.rowY[r] + L.pad + ink.size / 2);
    }
    return rows;
  }

  /** If a finished stroke was written inside a table cell, it belongs to that cell. */
  private anchorStroke(stroke: StrokeElement): StrokeElement {
    if (PENS[stroke.pen].tints) return stroke;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < stroke.points.length; i += 3) {
      minX = Math.min(minX, stroke.points[i]);
      maxX = Math.max(maxX, stroke.points[i]);
      minY = Math.min(minY, stroke.points[i + 1]);
      maxY = Math.max(maxY, stroke.points[i + 1]);
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    for (let i = this.scene.elements.length - 1; i >= 0; i--) {
      const el = this.scene.elements[i];
      if (el.type !== 'table' || el.locked) continue;
      const cell = cellAt(el, layoutTable(el, canvasMeasure), cx, cy);
      if (cell) return { ...stroke, anchor: { table: el.id, row: cell[0], col: cell[1] } };
    }
    return stroke;
  }

  /** Add a stroke; one written in a table grows its row to fit. Patches for one undo step. */
  private addStroke(stroke: StrokeElement): Patch[] {
    const patches = [this.scene.add(stroke)];
    const t = stroke.anchor && this.scene.byId(stroke.anchor.table);
    if (t?.type !== 'table') return patches;
    const after = this.fitTable({ ...t, inkRows: this.inkRows(t) });
    patches.push(this.scene.replace(t, after)!, ...this.moveTableInk(t, after));
    return patches;
  }

  /** A word written in a cell with Write as letters on becomes the cell's text. */
  private wordIntoCell(word: FinishedWord, strokes: StrokeElement[], text: string): void {
    const t = this.scene.byId(strokes[0].anchor!.table);
    if (t?.type !== 'table') return;
    const { row, col } = strokes[0].anchor!;
    const patches: Patch[] = [];
    for (const el of strokes) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    const old = t.rows[row]?.[col]?.text ?? '';
    const typed = setCellText(t, row, col, old ? `${old} ${text}` : text).table;
    const after = this.fitTable({ ...typed, inkRows: this.inkRows(typed) });
    patches.push(this.scene.replace(t, after)!, ...this.moveTableInk(t, after));
    this.lastEvent = `letters into cell: ${text}`;
    this.commit(patches, true);
    this.words.settle(word.ids, wordMetrics(strokes.map((s) => s.points)));
  }

  /** The corners of what is being typed in: a cell, or the whole box. */
  private editorCorners(el: TextElement | StickyElement | TableElement, cell?: [number, number]): [number, number][] {
    if (el.type !== 'table' || !cell) return boxCorners(el);
    const rect = cellRect(layoutTable(el, canvasMeasure), cell[0], cell[1]);
    return [
      toWorld(el, rect.x, rect.y),
      toWorld(el, rect.x + rect.w, rect.y),
      toWorld(el, rect.x + rect.w, rect.y + rect.h),
      toWorld(el, rect.x, rect.y + rect.h),
    ];
  }

  /** Pressing on a selected table's column border starts dragging it. */
  private startColDrag(x: number, y: number): boolean {
    const t = this.selectedTable();
    if (!t || t.locked) return false;
    const L: TableLayout = layoutTable(t, canvasMeasure);
    const border = borderAt(t, L, x, y, 10 / this.camera.zoom);
    if (!border) return false;
    this.colDrag = { original: t, current: t, border, startX: toLocal(t, x, y)[0], inkBefore: this.tableInk(t.id) };
    this.lastEvent = 'column border';
    return true;
  }

  private dragCol(x: number, y: number): void {
    const d = this.colDrag;
    if (!d) return;
    const lx = toLocal(d.original, x, y)[0];
    const width = d.original.colWidths[d.border - 1] + (lx - d.startX);
    const next = this.fitTable(resizeCol(d.original, d.border, width).table);
    this.applyTable(d.current, next);
    d.current = next;
    this.refreshFrame();
    this.sceneDirty = true;
    this.requestFrame();
  }

  // ── Eraser ────────────────────────────────────────────────────────────────

  private moveCursor(x: number, y: number): void {
    if (this.tool.type !== 'eraser') return;
    this.cursor = { x, y, r: this.tool.radius / this.camera.zoom };
    this.liveDirty = true;
    this.requestFrame();
  }

  /** Erase along the eraser's path from (ax, ay) to (bx, by), in world units. Ink only. */
  private eraseAlong(ax: number, ay: number, bx: number, by: number): void {
    const tool = this.tool;
    const session = this.erasing;
    if (tool.type !== 'eraser' || !session) return;

    const r = tool.radius / this.camera.zoom;
    let hit = false;

    if (tool.mode === 'stroke') {
      const els = this.scene.elements;
      const box = {
        minX: Math.min(ax, bx) - r,
        minY: Math.min(ay, by) - r,
        maxX: Math.max(ax, bx) + r,
        maxY: Math.max(ay, by) + r,
      };
      for (let i = els.length - 1; i >= 0; i--) {
        const el = els[i];
        if (el.type !== 'stroke' || el.locked) continue;
        if (!intersects(boundsOf(el), box) || !strokeHit(el, ax, ay, bx, by, r)) continue;
        const patch = this.scene.remove(el);
        if (patch) {
          session.patches.push(patch);
          hit = true;
        }
      }
    } else {
      // Step along the path in less than a radius at a time so a fast swipe leaves no gaps.
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (r * 0.5)));
      for (let s = 1; s <= steps; s++) {
        const t = s / steps;
        if (this.eraseAt(ax + (bx - ax) * t, ay + (by - ay) * t, r, session.patches)) hit = true;
      }
    }

    if (hit) {
      this.sceneDirty = true;
      this.requestFrame();
      this.syncState();
    }
  }

  /** Cut the eraser circle out of every stroke it touches, replacing each with its remains. */
  private eraseAt(cx: number, cy: number, r: number, patches: Patch[]): boolean {
    const els = this.scene.elements;
    const box = { minX: cx - r, minY: cy - r, maxX: cx + r, maxY: cy + r };
    let hit = false;
    for (let i = els.length - 1; i >= 0; i--) {
      const el = els[i];
      if (el.type !== 'stroke' || el.locked) continue;
      if (!intersects(boundsOf(el), box)) continue;
      const remains = erasePartial(el, cx, cy, r);
      if (!remains) continue;
      const removed = this.scene.remove(el);
      if (!removed) continue;
      patches.push(removed);
      remains.forEach((piece, k) => patches.push(this.scene.insert(piece, i + k)));
      hit = true;
    }
    return hit;
  }

  private finishErase(keep: boolean): void {
    const session = this.erasing;
    this.erasing = null;
    this.cursor = null;
    this.liveDirty = true;
    this.requestFrame();
    if (!session || session.patches.length === 0) return;

    if (keep) {
      this.lastEvent = 'erase';
      this.commit(session.patches);
    } else {
      for (let i = session.patches.length - 1; i >= 0; i--) this.scene.revert(session.patches[i]);
      this.sceneDirty = true;
      this.syncState();
    }
  }

  // ── Pan / zoom ────────────────────────────────────────────────────────────

  private gestureStart(): void {
    this.lastEvent = 'pan / zoom';
    this.turnFrom = this.pageInView()?.index ?? 0;
    this.gestureOnRuler = null;
    this.stopMotion();
    this.vx = 0;
    this.vy = 0;
    this.lastGestureT = 0;
  }

  private gestureChange(g: GestureDelta): void {
    // Two fingers that land on the ruler turn and slide it; anywhere else they move the page.
    this.gestureOnRuler ??= !!this.ruler && rulerZone(this.ruler, g.cx, g.cy) !== null;
    if (this.gestureOnRuler && this.ruler) {
      const moved = { ...this.ruler, x: this.ruler.x + g.dx, y: this.ruler.y + g.dy };
      this.ruler = turnRuler(moved, g.cx, g.cy, g.rotation);
      this.lastEvent = 'ruler';
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    let next = zoomAt(panBy(this.camera, g.dx, g.dy), g.cx, g.cy, g.scale);
    const setup = this.pages();
    if (setup && this.atFit(setup, next.zoom)) {
      // A steady page: at the fit, scrolling moves only up and down; flipping, only sideways.
      const held = this.pageCamera(setup, this.pageInView()?.index ?? 0);
      const zoomed = Math.abs(g.scale - 1) > 0.002;
      if (!zoomed)
        next =
          flowOf(setup) === 'flip' ? { ...next, y: held.y, zoom: held.zoom } : { ...next, x: held.x, zoom: held.zoom };
    }
    this.setCamera(next);

    const dt = this.lastGestureT ? g.t - this.lastGestureT : 0;
    if (dt > 0) {
      const a = 1 - Math.exp(-dt / 40);
      this.vx += (g.dx / dt - this.vx) * a;
      this.vy += (g.dy / dt - this.vy) * a;
    }
    this.lastGestureT = g.t;
  }

  private gestureEnd(t: number): void {
    if (this.gestureOnRuler && this.ruler) {
      const settled = settleAngle(this.ruler.angle);
      this.ruler = { ...this.ruler, angle: settled };
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    const recent = t - this.lastGestureT < 80;
    const setup = this.pages();
    if (setup && this.atFit(setup, this.camera.zoom, 0.12)) {
      // A steady page does not drift on after the fingers lift.
      if (flowOf(setup) === 'flip') this.turnPage(setup, recent ? this.vx : 0);
      else this.settleOnPages(true);
      this.persist('camera');
      return;
    }
    if (recent && Math.hypot(this.vx, this.vy) > INERTIA_MIN_SPEED) this.startInertia();
    else {
      this.persist('camera');
      this.settleOnPages(true);
    }
  }

  /** The page in view when a flip-mode gesture began, to turn from. */
  private turnFrom = 0;

  /**
   * Flipping, after a swipe at the fit: a flick or a drag past a fifth of the page turns
   * to the next or previous page (or pair); otherwise the page settles back.
   */
  private turnPage(setup: PageSetup, vx: number): void {
    const count = this.pageTotal(setup);
    const step = this.spread(setup) ? 2 : 1;
    const from = this.flipStart(setup, this.turnFrom);
    const r = this.flipRect(setup, from);
    const mid = this.camera.x + this.width / 2 / this.camera.zoom;
    const moved = (mid - (r.minX + r.maxX) / 2) / (r.maxX - r.minX);
    let to = from;
    if (vx < -0.25 || moved > 0.2) to = from + step;
    else if (vx > 0.25 || moved < -0.2) to = from - step;
    to = Math.max(0, Math.min(this.flipStart(setup, count - 1), to));
    this.lastEvent = to === from ? 'page held' : `turned to page ${to + 1}`;
    this.animateTo(this.flipCamera(setup, to, this.pageFitZoom(setup)), 300);
  }

  private startInertia(): void {
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(64, now - last);
      last = now;
      this.setCamera(panBy(this.camera, this.vx * dt, this.vy * dt));
      const decay = Math.exp(-dt / INERTIA_TAU);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < 0.01) {
        this.inertiaRaf = 0;
        this.persist('camera');
        this.settleOnPages();
        return;
      }
      this.inertiaRaf = requestAnimationFrame(step);
    };
    this.inertiaRaf = requestAnimationFrame(step);
  }

  private animateTo(target: Camera, ms = 320): void {
    this.stopMotion();
    const from = this.camera;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      this.setCamera(lerpCamera(from, target, easeOutCubic(t), this.width, this.height));
      if (t < 1) {
        this.animRaf = requestAnimationFrame(step);
      } else {
        this.animRaf = 0;
        this.persist('camera');
      }
    };
    this.animRaf = requestAnimationFrame(step);
  }

  private stopMotion(): void {
    if (this.inertiaRaf) {
      cancelAnimationFrame(this.inertiaRaf);
      this.inertiaRaf = 0;
    }
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = 0;
    }
  }

  private tap(fingers: number, x?: number, y?: number): void {
    this.lastEvent = `${fingers}-finger tap`;
    if (fingers === 3) return this.redo();
    // In pen mode a finger tap picks things: select it, or tap twice to type in it.
    if (fingers === 1 && this.arbiter.config.penOnly && x !== undefined && y !== undefined) {
      const w = screenToWorld(this.camera, x, y);
      // With the zoom box open, a tap on the page says where it writes next.
      if (this.box && this.onAPage(w.x, w.y)) return this.boxTargetTo(w.x, w.y);
      this.tapSelect(w.x, w.y, performance.now());
      return;
    }
    if (fingers !== 2) return;
    // Two taps in quick succession fit the page; a single one undoes, a moment later.
    if (this.twoTapTimer) {
      clearTimeout(this.twoTapTimer);
      this.twoTapTimer = undefined;
      this.lastEvent = 'two-finger double-tap';
      this.toggleFit();
      return;
    }
    this.twoTapTimer = setTimeout(() => {
      this.twoTapTimer = undefined;
      this.undo();
    }, 250);
  }

  /** Fit everything on screen; the second time, go back to where the view was. */
  private toggleFit(): void {
    const fr = this.fitReturn;
    const c = this.camera;
    const near = (a: Camera, b: Camera) =>
      Math.abs(a.x - b.x) * a.zoom < 2 && Math.abs(a.y - b.y) * a.zoom < 2 && Math.abs(a.zoom / b.zoom - 1) < 0.01;
    if (fr && near(c, fr.fitted)) {
      this.fitReturn = null;
      this.animateTo(fr.before);
      return;
    }
    // On pages: fit the page in view across the screen.
    const setup = this.pages();
    const b = unionBounds(this.scene.elements);
    const fitted = setup
      ? this.pageCamera(setup, this.pageInView()?.index ?? 0)
      : b
        ? fitBounds(b, this.width, this.height)
        : { x: 0, y: 0, zoom: 1 };
    this.fitReturn = { before: { ...c }, fitted };
    this.animateTo(fitted);
  }

  /** Three-finger swipes: up types, left and right undo and redo, down hides the controls. */
  private swipe(fingers: number, dir: SwipeDirection, cx: number, cy: number): void {
    if (!this.gestures.threeFinger || fingers < 3) return;
    this.lastEvent = `${fingers}-finger swipe ${dir}`;
    if (dir === 'left') this.undo();
    else if (dir === 'right') this.redo();
    else if (dir === 'down') this.request('focus');
    else this.quickText(cx, cy);
  }

  /**
   * A text box where the fingers were, open for typing. This runs inside the fingers'
   * lift, so the browser lets the keyboard come up.
   */
  private quickText(sx: number, sy: number): void {
    this.commitEditing();
    if (this.selection.length) this.select([]);
    const w = screenToWorld(this.camera, sx, sy);
    const d = this.textDefaults;
    const color = this.tool.type === 'pen' ? this.tool.color : d.color;
    const style = { font: d.font, weight: d.weight };
    const box = measureTextBox('', d.fontSize, canvasMeasure, style);
    const el: TextElement = {
      id: newId(),
      type: 'text',
      cx: w.x + box.w / 2,
      cy: w.y,
      w: box.w,
      h: box.h,
      rotation: 0,
      text: '',
      color,
      fontSize: d.fontSize,
      font: d.font,
      weight: d.weight,
    };
    this.scene.add(el);
    this.startEditing(el, true);
  }

  /** If this stroke is a scratch-out over something, erase that and the scratch. */
  private scribbleOut(live: StrokeElement, t: number): boolean {
    if (!this.gestures.scribble || this.rulerEdge || this.tool.type !== 'pen') return false;
    if (PENS[live.pen].tints) return false;
    if (!isScribble(live.points, this.camera.zoom, t - this.strokeStartT)) return false;
    const targets = scribbleTargets(live.points, this.scene.elements, live.size + 3 / this.camera.zoom);
    if (targets.length === 0) return false;
    this.finishTweens();
    const patches: Patch[] = [];
    for (const el of targets) {
      const removed = this.scene.remove(el);
      if (removed) patches.push(removed);
    }
    this.lastEvent = `scribbled out ${targets.length}`;
    this.closeWords();
    this.commit(patches);
    return true;
  }

  // ── DOM events ────────────────────────────────────────────────────────────

  private local(e: { clientX: number; clientY: number }) {
    return { x: e.clientX - this.originX, y: e.clientY - this.originY };
  }

  private capture(id: number): void {
    try {
      this.host.setPointerCapture(id);
    } catch {
      // The pointer is already gone; nothing to capture.
    }
  }

  /** Where the canvas sits in the window; checked at each touch, as a transition may have moved it. */
  private syncOrigin(): void {
    const rect = this.host.getBoundingClientRect();
    this.originX = rect.left;
    this.originY = rect.top;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.syncOrigin();
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (this.editing) {
      // Touches inside the text field belong to it; a touch anywhere else finishes typing.
      if (!this.editing.field.contains(e.target as Node)) this.commitEditing();
      return;
    }
    this.stopMotion();
    const { x, y } = this.local(e);

    if (e.pointerType === 'mouse') {
      this.clearHover();
      if (e.button === 2) {
        // The right button: its context menu follows.
        this.rightDownAt = performance.now();
        return;
      }
      if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
        e.preventDefault();
        this.mousePan = { id: e.pointerId, x, y };
        this.capture(e.pointerId);
        this.setCursor('grabbing');
        return;
      }
      if (e.button !== 0) return;
    }

    // The zoom box: a touch in it writes on the page through it; one on the target
    // rectangle on the page moves it.
    if (this.box) {
      if (insideBox(this.box.rect, x, y)) {
        const takes = this.boxIds.size === 0 && (looksLikePen(e) || !this.arbiter.config.penOnly);
        if (!takes) return;
        this.boxIds.add(e.pointerId);
      } else if (this.startTargetDrag(e, x, y)) {
        return;
      }
    }

    noteInput(e);
    const pen = looksLikePen(e);
    if (pen) {
      this.penIds.add(e.pointerId);
      this.penDown(e);
    }

    this.capture(e.pointerId);
    this.downIds.add(e.pointerId);
    if (pen && !penContact(penPressure(e), false, this.liftAt(), 0)) {
      // Down by the pointer's account, but not on the glass: nothing is drawn yet.
      this.airborne.add(e.pointerId);
      this.lastEvent = 'pen in the air';
      this.reportDebug(e, 1);
      return;
    }
    const kind = pen ? 'pen' : e.pointerType === 'mouse' ? 'mouse' : 'touch';
    const at = this.mapIn(e.pointerId, x, y);
    this.arbiter.down({
      id: e.pointerId,
      x: at.x,
      y: at.y,
      t: e.timeStamp,
      kind,
      contact: kind === 'touch' ? Math.max(e.width, e.height) : 0,
      pressure: realPressure(e),
    });
    this.clearFingerHold();
    if (kind === 'touch' && this.arbiter.config.penOnly && this.downIds.size === 1 && this.arbiter.mode === 'gesture') {
      const id = e.pointerId;
      this.fingerHold = { id, x, y, timer: setTimeout(() => this.onFingerHold(id), PRESS_MS) };
    }
    this.reportDebug(e, 1);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointerListeners.size) {
      const at = this.local(e);
      const w = screenToWorld(this.camera, at.x, at.y);
      for (const fn of this.pointerListeners) fn(w);
    }
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      const { x, y } = this.local(e);
      this.setCamera(panBy(this.camera, x - this.mousePan.x, y - this.mousePan.y));
      this.mousePan.x = x;
      this.mousePan.y = y;
      return;
    }
    if (this.targetDrag && this.targetDrag.id === e.pointerId) {
      const at = this.local(e);
      this.dragTarget(at.x, at.y);
      return;
    }
    if (!this.downIds.has(e.pointerId)) {
      const at = this.local(e);
      const over = this.box && insideBox(this.box.rect, at.x, at.y);
      if (looksLikePen(e) && e.buttons === 0 && !over) this.penHover(e);
      else if (e.pointerType === 'mouse' && e.buttons === 0) {
        this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
        this.mouseHover(at.x, at.y);
      }
      return;
    }
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };

    const hold = this.fingerHold;
    if (hold && hold.id === e.pointerId) {
      const at = this.local(e);
      if (Math.hypot(at.x - hold.x, at.y - hold.y) > PRESS_SLOP) this.clearFingerHold();
    }

    // The screen samples touch faster than frames are delivered; coalesced events
    // carry every intermediate sample, which keeps fast strokes smooth.
    const coalesced = e.getCoalescedEvents?.();
    const events = coalesced && coalesced.length > 0 ? coalesced : [e];
    const pen = this.penIds.has(e.pointerId);
    for (const ev of events) {
      const local = this.local(ev);
      const { x, y } = this.mapIn(e.pointerId, local.x, local.y);
      if (pen && this.penLift(ev, x, y)) continue;
      this.arbiter.move({ id: e.pointerId, x, y, t: ev.timeStamp, pressure: realPressure(ev) });
    }
    this.reportDebug(e, events.length);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      this.persist('camera');
      this.refreshCursor();
      return;
    }
    if (this.fingerHold?.id === e.pointerId) this.clearFingerHold();
    if (this.targetDrag?.id === e.pointerId) {
      this.targetDrag = null;
      return;
    }
    if (!this.downIds.delete(e.pointerId)) return;
    const local = this.local(e);
    const { x, y } = this.mapIn(e.pointerId, local.x, local.y);
    this.boxIds.delete(e.pointerId);
    if (!this.airborne.delete(e.pointerId)) {
      this.arbiter.up({ id: e.pointerId, x, y, t: e.timeStamp, pressure: realPressure(e) });
    }
    if (this.penIds.delete(e.pointerId)) this.penUp();
    this.reportDebug(e, 0);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      return;
    }
    if (this.targetDrag?.id === e.pointerId) this.targetDrag = null;
    this.boxIds.delete(e.pointerId);
    if (!this.downIds.delete(e.pointerId)) return;
    this.lastEvent = 'touch taken by system';
    if (!this.airborne.delete(e.pointerId)) this.arbiter.cancel(e.pointerId, e.timeStamp);
    if (this.penIds.delete(e.pointerId)) this.penUp();
    this.reportDebug(e, 0);
  };

  private onPointerLeave = (e: PointerEvent): void => {
    for (const fn of this.pointerListeners) fn(null);
    if (e.pointerType === 'pen') this.clearHover();
    if (e.pointerType === 'mouse') {
      this.lastMouse = null;
      this.clearHover();
      if (this.hoverId || (this.cursor && !this.erasing)) {
        this.hoverId = null;
        if (!this.erasing) this.cursor = null;
        this.liveDirty = true;
        this.requestFrame();
      }
    }
  };

  // ── The mouse: what is under it, and the cursor ───────────────────────────

  /**
   * Which side handles the one selected thing has: all four for what stretches, the
   * left and right for a text box (they set the width its text wraps in), else none.
   */
  private sideHandles(): boolean | 'ew' {
    if (this.selection.length !== 1) return false;
    const el = this.scene.byId(this.selection[0]);
    if (!el || el.locked) return false;
    if (stretchable(el)) return true;
    return el.type === 'text' ? 'ew' : false;
  }

  private setCursor(css: string): void {
    if (css === this.cursorCss) return;
    this.cursorCss = css;
    this.host.style.cursor = css;
  }

  /** Check the cursor again where the mouse is, after something changed under it. */
  private refreshCursor(): void {
    if (this.lastMouse) this.setCursor(this.cursorFor(this.lastMouse.x, this.lastMouse.y));
    else this.setCursor(this.spaceHeld || this.tool.type === 'hand' ? 'grab' : '');
  }

  /** The cursor for a screen point: what pressing there would do. '' is the pen's dot. */
  private cursorFor(sx: number, sy: number): string {
    if (this.mousePan || this.handPan) return 'grabbing';
    const tool = this.tool;
    if (tool.type === 'hand' || this.spaceHeld) return 'grab';
    if (this.ruler && rulerZone(this.ruler, sx, sy) === 'body') return 'move';
    const w = screenToWorld(this.camera, sx, sy);
    const writes =
      tool.type === 'pen' ||
      tool.type === 'shape' ||
      tool.type === 'text' ||
      tool.type === 'sticky' ||
      tool.type === 'table';
    if (writes && !this.onAPage(w.x, w.y)) return 'default';
    switch (tool.type) {
      case 'lasso': {
        if (this.frame && !this.state.selection?.locked) {
          const h = handleAt(this.frame, this.camera, sx, sy, {
            sides: this.sideHandles(),
            reach: HANDLE_REACH_FINE,
            rotate: !this.hasFrameSelected(),
          });
          if (h === 'rotate') return ROTATE_CURSOR;
          if (h === 'move') return 'move';
          if (h) return resizeCursor(h, this.frame.rotation);
        }
        const hit = this.topmostAt(w.x, w.y);
        return hit && !hit.locked ? 'move' : 'default';
      }
      case 'eraser':
        return 'none';
      case 'shape':
      case 'sticky':
      case 'table':
        return 'crosshair';
      case 'text':
        return 'text';
      case 'frame':
        return this.pages() ? 'not-allowed' : 'crosshair';
      default:
        return '';
    }
  }

  /**
   * A mouse moves over the page with no button down: a preview of the pen's tip, the
   * eraser's reach, an outline round what Select would pick, and the right cursor.
   */
  private mouseHover(sx: number, sy: number): void {
    this.lastMouse = { x: sx, y: sy };
    const w = screenToWorld(this.camera, sx, sy);
    const tool = this.tool;
    let dirty = false;
    if (tool.type === 'pen' && !this.editing && this.onAPage(w.x, w.y)) {
      this.hover = { x: w.x, y: w.y, r: tool.size / 2, color: tool.color };
      dirty = true;
    } else if (this.hover) {
      this.hover = null;
      dirty = true;
    }
    if (tool.type === 'eraser') {
      this.cursor = { x: w.x, y: w.y, r: tool.radius / this.camera.zoom };
      dirty = true;
    } else if (this.cursor && !this.erasing) {
      this.cursor = null;
      dirty = true;
    }
    let over: string | null = null;
    if (tool.type === 'lasso' && !this.editing) {
      const hit = this.topmostAt(w.x, w.y);
      if (hit && !this.selection.includes(hit.id)) over = hit.id;
    }
    if (over !== this.hoverId) {
      this.hoverId = over;
      dirty = true;
    }
    this.setCursor(this.cursorFor(sx, sy));
    if (dirty) {
      this.liveDirty = true;
      this.requestFrame();
    }
  }

  /** The outline round what a mouse resting with Select in hand is over. */
  private hoverOutline(): Box | null {
    if (!this.hoverId) return null;
    const el = this.scene.byId(this.hoverId);
    if (!el) return null;
    const outer = outerGroupOf(el);
    if (outer && outer !== this.enteredGroup) {
      const b = tightBounds(this.scene.elements.filter((e) => e.groupIds?.includes(outer)));
      if (b)
        return {
          cx: (b.minX + b.maxX) / 2,
          cy: (b.minY + b.maxY) / 2,
          w: b.maxX - b.minX,
          h: b.maxY - b.minY,
          rotation: 0,
        };
    }
    if (el.type !== 'stroke') return { cx: el.cx, cy: el.cy, w: el.w, h: el.h, rotation: el.rotation };
    const b = boundsOf(el);
    return {
      cx: (b.minX + b.maxX) / 2,
      cy: (b.minY + b.maxY) / 2,
      w: b.maxX - b.minX,
      h: b.maxY - b.minY,
      rotation: 0,
    };
  }

  // ── Active pens ───────────────────────────────────────────────────────────

  /**
   * A pen touches down. The first one switches the page to pen mode. The eraser end, or
   * the side button, picks a different tool for just this stroke.
   */
  private liftAt(): number {
    return this.stylus.liftAt ?? LIFT_DEFAULT;
  }

  /**
   * A pen sample while the pen says it is down: lift off when it stops pressing, land
   * again when it presses. True when the sample was used up here (the pen is in the air,
   * or has just landed and started a new line).
   */
  private penLift(ev: PointerEvent, x: number, y: number): boolean {
    const id = ev.pointerId;
    const air = this.airborne.has(id);
    const touching = penContact(penPressure(ev), !air, this.liftAt());
    if (!air && !touching) {
      this.arbiter.up({ id, x, y, t: ev.timeStamp });
      this.airborne.add(id);
      this.lastEvent = 'pen lifted';
      this.penHover(ev);
      return true;
    }
    if (air && touching) {
      this.airborne.delete(id);
      this.clearHover();
      this.arbiter.down({ id, x, y, t: ev.timeStamp, kind: 'pen', contact: 0, pressure: realPressure(ev) });
      return true;
    }
    if (air) {
      this.penHover(ev);
      return true;
    }
    return false;
  }

  private penDown(e: PointerEvent): void {
    this.clearHover();
    this.penButtons = e.buttons;
    this.notePen();
    if (this.heldTool || this.arbiter.mode === 'stroke') return;
    const eraserEnd = (e.buttons & 32) !== 0 || e.button === 5;
    const barrel = (e.buttons & 2) !== 0;
    const eraser: ToolConfig = { type: 'eraser', ...this.stylus.eraser };
    const override: ToolConfig | null = eraserEnd
      ? eraser
      : barrel && this.stylus.barrel === 'eraser'
        ? eraser
        : barrel && this.stylus.barrel === 'lasso'
          ? { type: 'lasso' }
          : null;
    if (!override) return;
    this.heldTool = this.tool;
    this.tool = override;
    this.lastEvent = eraserEnd ? 'pen eraser end' : `pen button: ${this.stylus.barrel}`;
  }

  /** The pen lifts: a button stroke hands back the tool that was in hand. */
  private penUp(): void {
    const held = this.heldTool;
    if (!held) return;
    const wasLasso = this.tool.type === 'lasso';
    this.heldTool = null;
    this.tool = held;
    this.cursor = null;
    this.liveDirty = true;
    this.requestFrame();
    // Something was picked up with the button: switch to the lasso so it can be moved.
    if (wasLasso && this.selection.length > 0) this.request('use-lasso');
  }

  /** The pen hovers: show where its ink would land; the side button may undo. */
  private penHover(e: PointerEvent): void {
    // Surface pens hover before they touch: that is enough to know a pen is here.
    this.notePen();
    this.arbiter.penHover(e.timeStamp);
    const pressed = (e.buttons & 2) !== 0 && (this.penButtons & 2) === 0;
    this.penButtons = e.buttons;
    if (pressed && this.stylus.barrel === 'undo') this.undo();

    const tool = this.tool;
    if (tool.type !== 'pen' || this.editing) return this.clearHover();
    const { x, y } = this.local(e);
    const w = screenToWorld(this.camera, x, y);
    this.hover = { x: w.x, y: w.y, r: tool.size / 2, color: tool.color };
    this.liveDirty = true;
    this.requestFrame();
    clearTimeout(this.hoverTimer);
    this.hoverTimer = setTimeout(() => this.clearHover(), 400);
  }

  private clearHover(): void {
    clearTimeout(this.hoverTimer);
    if (!this.hover) return;
    this.hover = null;
    this.liveDirty = true;
    this.requestFrame();
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.stopMotion();
    const { x, y } = this.local(e);
    if (this.ruler && rulerZone(this.ruler, x, y) === 'body') {
      // With a mouse, the wheel turns the ruler under the cursor.
      this.ruler = turnRuler(this.ruler, x, y, (e.deltaY > 0 ? 1 : -1) * (Math.PI / 180));
      this.liveDirty = true;
      this.requestFrame();
      return;
    }
    // Wheels may count in lines or pages rather than pixels.
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.height : 1;
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    const zooming = e.ctrlKey || e.metaKey;
    // Shift turns a mouse wheel sideways.
    if (e.shiftKey && !zooming && dx === 0) {
      dx = dy;
      dy = 0;
    }
    // Trackpad pinch arrives as ctrl+wheel in small steps; a mouse wheel's notch is big,
    // so each notch zooms a fixed tenth.
    const factor = Math.abs(dy) >= 50 ? (dy > 0 ? 1 / 1.1 : 1.1) : Math.exp(-dy * 0.01);
    const next = zooming ? zoomAt(this.camera, x, y, factor) : panBy(this.camera, -dx, -dy);
    // On pages, the wheel stops at the first and last page instead of running off them.
    const setup = this.pages();
    if (setup && flowOf(setup) === 'flip' && !(e.ctrlKey || e.metaKey) && this.atFit(setup, this.camera.zoom)) {
      // Flipping at the fit: a wheel or two-finger swipe turns the page, one turn at a time.
      this.wheelTurn += Math.abs(dx) > Math.abs(dy) ? dx : dy;
      const now = performance.now();
      if (Math.abs(this.wheelTurn) > 60 && now - this.wheelTurnT > 380) {
        this.wheelTurnT = now;
        this.turnBy(this.wheelTurn > 0 ? 1 : -1);
        this.wheelTurn = 0;
      }
      return;
    }
    this.setCamera(setup ? this.pagesView(setup, next) : next);
    this.persist('camera');
  };

  private wheelTurn = 0;
  private wheelTurnT = 0;

  /** Go on (or back) a page, or a pair of pages when two show side by side. */
  turnBy(direction: 1 | -1): void {
    const setup = this.pages();
    if (!setup) return;
    const i = this.pageInView()?.index ?? 0;
    const step = this.spread(setup) ? 2 : 1;
    const from = flowOf(setup) === 'flip' ? this.flipStart(setup, i) : i;
    this.goToPage(from + direction * step);
  }

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
    // Only a right click opens the menu here; a long touch opens it by holding still.
    if (performance.now() - this.rightDownAt > 1500 || this.editing) return;
    this.rightDownAt = 0;
    const { x, y } = this.local(e as MouseEvent);
    const w = screenToWorld(this.camera, x, y);
    // Right-clicking something not already selected selects it, as Excalidraw does.
    const onSelection = this.frame && handleAt(this.frame, this.camera, x, y, { reach: HANDLE_REACH_FINE });
    if (!onSelection) {
      const hit = this.topmostAt(w.x, w.y);
      this.select(hit ? this.pickIds(hit) : []);
    }
    this.openMenu(x, y);
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (this.editing) {
      if (e.key === 'Escape') this.commitEditing();
      return;
    }
    // Typing in a control elsewhere on the page is not a canvas shortcut.
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;

    if (e.code === 'Space') {
      if (!this.spaceHeld) {
        this.spaceHeld = true;
        this.refreshCursor();
      }
      return;
    }
    // On pages, Page Up and Page Down turn the pages, and the arrows too when flipping
    // with nothing selected (with something selected, they move it).
    const setup = this.pages();
    if (setup) {
      const arrows = flowOf(setup) === 'flip' && this.selection.length === 0;
      const next = e.key === 'PageDown' || (arrows && e.key === 'ArrowRight');
      const back = e.key === 'PageUp' || (arrows && e.key === 'ArrowLeft');
      if (next || back) {
        e.preventDefault();
        this.turnBy(next ? 1 : -1);
        return;
      }
    }

    if (!setup && (e.key === 'PageDown' || e.key === 'PageUp') && this.stepFrame(e.key === 'PageDown' ? 1 : -1)) {
      e.preventDefault();
      return;
    }

    const cut = shortcutFor(e);
    if (!cut) return;
    const has = this.selection.length > 0;
    const free = has && !this.state.selection?.locked;
    const run = (ok: boolean, fn: () => void) => {
      if (!ok) return;
      e.preventDefault();
      fn();
    };
    switch (cut.kind) {
      case 'undo':
        return run(true, () => this.undo());
      case 'redo':
        return run(true, () => this.redo());
      case 'duplicate':
        return run(free, () => this.duplicateSelection());
      case 'selectAll':
        return run(true, () => this.selectAll());
      case 'delete':
        return run(free, () => this.deleteSelection());
      case 'zoomIn':
        return run(true, () => this.zoomBy(1.25));
      case 'zoomOut':
        return run(true, () => this.zoomBy(0.8));
      case 'zoomReset':
        return run(true, () => this.zoomTo(1));
      case 'fitAll':
        return run(true, () => this.fitContent());
      case 'fitSelection':
        return run(true, () => this.fitSelection());
      case 'forward':
        return run(free, () => this.bringForward());
      case 'backward':
        return run(free, () => this.sendBackward());
      case 'front':
        return run(free, () => this.bringToFront());
      case 'back':
        return run(free, () => this.sendToBack());
      case 'lock':
        return run(has, () => this.toggleLock());
      case 'nudge':
        return run(free, () => this.nudgeSelection(cut.dx, cut.dy));
      case 'edit':
        return run(has, () => this.editSelected());
      case 'deselect':
        if (has) this.select([]);
        return;
      case 'group':
        return run(free, () => this.groupSelection());
      case 'ungroup':
        return run(free, () => this.ungroupSelection());
      case 'flipX':
        return run(free, () => this.flipSelection('x'));
      case 'flipY':
        return run(free, () => this.flipSelection('y'));
      case 'align':
        return run(free, () => this.alignSelection(cut.how));
      case 'copyStyle':
        return run(has, () => this.copyStyle());
      case 'pasteStyle':
        return run(free, () => this.pasteStyle());
      default:
        // Tools and help belong to the interface.
        return;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys = { shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    if (e.code === 'Space') {
      this.spaceHeld = false;
      this.refreshCursor();
    }
  };

  private reportDebug(e: PointerEvent, samples: number): void {
    if (!this.debugListener) return;
    const now = e.timeStamp;
    for (let i = 0; i < samples; i++) this.sampleTimes.push(now);
    while (this.sampleTimes.length > 0 && now - this.sampleTimes[0] > 1000) this.sampleTimes.shift();
    this.debugListener({
      kind: e.pointerType,
      contact: Math.round(Math.max(e.width, e.height)),
      pressure: Math.round(e.pressure * 100) / 100,
      mode: this.arbiter.mode,
      pointers: this.downIds.size,
      samplesPerSec: this.sampleTimes.length,
      last: this.lastEvent,
    });
  }
}

/** Only active pens report meaningful pressure; touch reports a constant or noise. */
function realPressure(e: PointerEvent): number | undefined {
  return looksLikePen(e) && e.pressure > 0 && !(e.pointerType !== 'pen' && e.pressure === 0.5) ? e.pressure : undefined;
}

/** A new shape's look from its tool: fill and corners for closed shapes, ends for lines. */
function shapeLook(kind: ShapeElement['kind'], style: ShapeStyle | undefined): Partial<ShapeElement> {
  if (!style) return {};
  const line = kind === 'line' || kind === 'arrow';
  const out: Partial<ShapeElement> = {};
  if (style.dash && style.dash !== 'solid') out.dash = style.dash;
  if (style.opacity !== undefined && style.opacity < 1) out.opacity = style.opacity;
  if (line) {
    if (style.startHead) out.startHead = style.startHead;
    if (style.endHead && kind === 'line') out.endHead = style.endHead;
  } else {
    if (style.fill) {
      out.fill = style.fill;
      if (style.fillStyle) out.fillStyle = style.fillStyle;
    }
    if (style.round && kind !== 'ellipse') out.round = true;
  }
  return out;
}
