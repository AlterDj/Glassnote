/** Everything the engine keeps track of, and the calls one part makes into another. */
import type { BlockKind, CalloutIcon, CalloutTone } from '../blocks';
import type { FindMatch } from '../find';
import type { TextProblem } from '../engineTypes';
import { History, Scene, type Patch } from '../history';
import type { Arbiter } from '../input/arbiter';
import { type PointerKind } from '../input/arbiter';
import { LIFT_DEFAULT } from '../input/pen';
import { WordFinder, type NeatLevel } from '../ink/neaten';
import type { StrokeBuilder } from '../ink/strokeBuilder';
import { AUTO_INK, DEFAULT_PAPER } from '../pens';
import type { PaintEnv } from '../render/paint';
import type { Renderer } from '../render/renderer';
import { type ChangeOutlines, type Cursor, type OtherPerson } from '../render/renderer';
import { type Ruler } from '../tools/ruler';
import {
  type Bounds,
  type Box,
  type Paper,
  type SceneElement,
  type FrameElement,
  type ShapeElement,
  type StickyElement,
  type StrokeElement,
  type TableElement,
  type TextElement,
  type ToolConfig,
} from '../types';
import { type PageSetup } from '../pageSetup';
import { BOX_FACTOR, type BoxRect, type ZoomTarget } from '../zoomBox';
import { type Guide } from '../snap';
import { type StylePatch } from '../style';
import { type Camera } from '../viewport';
import type {
  SelectionInfo,
  TableData,
  EngineState,
  DebugInfo,
  PersistKind,
  EngineRequest,
  GestureConfig,
  TextDefaults,
  StylusConfig,
  LettersConfig,
  TouchReport,
} from '../engineTypes';
import { type LetterLine, newLetterLine, type LaserTrail, type Transforming, type Editing } from './shared';

export abstract class EngineBase {
  constructor(readonly host: HTMLElement) {}

  protected tool: ToolConfig = { type: 'pen', pen: 'fountain', color: AUTO_INK, size: 3 };

  protected paper: Paper = DEFAULT_PAPER;

  protected fitPageOnOpen = false;

  protected noteTitle = '';

  protected headerEdit: number | null = null;

  /** The zoom writing box, while it is open. */
  protected box: { el: HTMLDivElement; renderer: Renderer; rect: BoxRect; target: ZoomTarget; factor: number } | null =
    null;

  protected boxIds = new Set<number>();

  protected boxStroke = false;

  protected boxInkRight = -Infinity;

  protected boxDirty = false;

  /** The box's magnification, kept for the next time it opens. */
  protected boxFactor = BOX_FACTOR;

  protected targetDrag: { id: number; dx: number; dy: number } | null = null;

  /** The current touch began on the desk around the pages, so it writes nothing. */
  protected offPage = false;

  protected placeOnOpen = false;

  /** Screen space the controls cover at the top and bottom; pages settle clear of it. */
  protected insets = { top: 76, bottom: 84, left: 0, right: 0 };

  /** The number of pages, worked out again when the writing changes. */
  protected pageCountCache: number | null = null;

  protected sceneCanvas!: HTMLCanvasElement;

  protected liveCanvas!: HTMLCanvasElement;

  protected renderer!: Renderer;

  protected resizeObserver!: ResizeObserver;

  protected arbiter!: Arbiter;

  protected camera: Camera = { x: 0, y: 0, zoom: 1 };

  protected scene = new Scene();

  protected history = new History();

  // What the current touch is doing.
  protected downX = 0;

  protected downY = 0;

  protected builder: StrokeBuilder | null = null;

  protected live: StrokeElement | null = null;

  /** The clean shape a held stroke has snapped to; committed instead of the stroke. */
  protected snapped: SceneElement | null = null;

  protected holdX = 0;

  protected holdY = 0;

  protected holdTimer!: ReturnType<typeof setTimeout> | undefined;

  // Neat writing: words found as they are written, and strokes easing into their tidy form.
  protected neat: NeatLevel = 'off';

  protected words = new WordFinder();

  protected wordTimer!: ReturnType<typeof setTimeout> | undefined;

  /** `from` null: the stroke draws itself in, start to end, instead of moving. */
  protected tweens = new Map<string, { from: number[] | null; to: StrokeElement; start: number; ms: number }>();

  protected letters: LettersConfig = {
    on: false,
    langs: ['en', 'de'],
    prefer: 'en',
    style: 'print',
    myWords: [],
    matchStyle: true,
  };

  protected letterLine: LetterLine = newLetterLine();

  /** Readings come back in any order; words are placed in the order they were written. */
  protected letterQueue: Promise<void> = Promise.resolve();

  protected lettersWarned = false;

  // Active pens: the tool to go back to after a button stroke, and the hover preview.
  protected stylus: StylusConfig = {
    auto: true,
    penSeen: false,
    barrel: 'eraser',
    eraser: { mode: 'stroke', radius: 14 },
    fingers: 'auto',
    liftAt: LIFT_DEFAULT,
  };

  /** Pens that are still "down" but have lifted off the glass. */
  protected airborne = new Set<number>();

  protected heldTool: ToolConfig | null = null;

  /** The held tool was swapped for a finger in pen mode (not for a pen button). */
  protected fingerHeld = false;

  /** A finger resting still in pen mode: after a moment it selects, or offers Paste. */
  protected fingerHold: { id: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;

  /** Where the Paste menu was asked for, on screen. */
  protected pasteAt: { x: number; y: number } | null = null;

  /** The Paste menu opened under a stroke still in progress. */
  protected pasteArmed = false;

  /** Pointers that are pens, whatever the browser called them. */
  protected penIds = new Set<number>();

  /** The view before it moved out of the keyboard's way, and where it moved to. */
  protected keyboardPan: { before: Camera; after: Camera } | null = null;

  protected gestures: GestureConfig = { threeFinger: true, scribble: true };

  protected textDefaults: TextDefaults = { fontSize: 22, font: 'sans', weight: 400, color: AUTO_INK };

  /** A two-finger tap waits briefly in case a second one makes it a double-tap. */
  protected twoTapTimer!: ReturnType<typeof setTimeout> | undefined;

  /** Where the view was before a double-tap fitted it, and what it fitted to. */
  protected fitReturn: { before: Camera; fitted: Camera } | null = null;

  protected strokeStartT = 0;

  /** The view the scene canvas was last painted at; it is moved, not repainted, between. */
  protected viewBase: Camera | null = null;

  protected viewMoved = false;

  protected lastPaintT = 0;

  protected settleTimer!: ReturnType<typeof setTimeout> | undefined;

  /** The table cell last tapped, for the row and column buttons. */
  protected activeCell: { id: string; row: number; col: number } | null = null;

  /** A column border being dragged. */
  protected colDrag: {
    original: TableElement;
    current: TableElement;
    border: number;
    startX: number;
    inkBefore: StrokeElement[];
  } | null = null;

  protected penButtons = 0;

  protected hover: { x: number; y: number; r: number; color: string } | null = null;

  protected hoverTimer!: ReturnType<typeof setTimeout> | undefined;

  protected tweenRaf = 0;

  protected pressTimer!: ReturnType<typeof setTimeout> | undefined;

  /** An eraser drag in progress: everything it has changed so far, and where it last was. */
  protected erasing: { patches: Patch[]; x: number; y: number } | null = null;

  protected cursor: Cursor | null = null;

  protected shapeDraft: ShapeElement | null = null;
  /** Connectors moved along with what they are attached to during a drag or while typing: how they were before. */
  protected connectorBefore = new Map<string, SceneElement>();
  /** Whether dragging a line's end attaches it to the thing it is dropped on (the line tool's Connect). */
  protected connectOn = false;
  /** Where a connector's end could attach, shown while one is drawn or dragged: side points, and the one it would take. */
  protected connectHints: { x: number; y: number; on: boolean }[] | null = null;

  /** A frame being dragged out. */
  protected frameDraft: FrameElement | null = null;

  /** The frame whose name is being changed. */
  protected frameToName: string | null = null;

  protected lasso: number[] | null = null;

  protected lassoLength = 0;

  protected transforming: Transforming | null = null;

  protected selection: string[] = [];

  protected frame: Box | null = null;

  protected lastTap = { id: '', t: 0 };

  protected editing: Editing | null = null;

  /** The kind of the edit about to land in the field, and what it types, for its undo steps. */
  protected fieldInput: { kind: string; data: string | null } | null = null;

  protected laser: LaserTrail[] = [];

  protected laserLive: LaserTrail | null = null;

  protected laserRaf = 0;

  protected ruler: Ruler | null = null;

  /** Remembered so the ruler comes back at the angle it was last left at. */
  protected rulerAngle = 0;

  /** Where the finger moving the ruler was last seen. */
  protected rulerDrag: { x: number; y: number } | null = null;

  /** The Hand tool is dragging the view: where the pointer was last. */
  protected handPan: { x: number; y: number } | null = null;

  /** The edge the current stroke runs along, or 0 for a freehand stroke. */
  protected rulerEdge: 1 | -1 | 0 = 0;

  /** Whether the current two-finger gesture is handling the ruler; null until decided. */
  protected gestureOnRuler: boolean | null = null;

  protected assets = new Map<string, CanvasImageSource>();

  protected assetUse = new Map<string, number>();

  protected useClock = 0;

  protected assetsPending = new Set<string>();

  protected assetLoader: ((id: string) => Promise<Blob | null>) | null = null;

  protected width = 0;

  protected height = 0;

  protected originX = 0;

  protected originY = 0;

  protected raf = 0;

  protected sceneDirty = true;

  protected liveDirty = true;

  protected vx = 0;

  protected vy = 0;

  protected lastGestureT = 0;

  protected inertiaRaf = 0;

  protected animRaf = 0;

  protected mousePan: { id: number; x: number; y: number } | null = null;

  protected spaceHeld = false;

  /** Modifier keys, as the last pointer or key event had them. */
  protected keys = { shift: false, alt: false, ctrl: false };

  /** The group stepped into with a double tap: its members are picked one at a time. */
  protected enteredGroup: string | null = null;

  /** Snapping guides showing while something moves. */
  protected guides: Guide[] = [];

  /** Whether moving and stretching snap to other things. */
  protected snapping = true;

  /** What kind of pointer the current touch is. */
  protected downKind: PointerKind = 'touch';

  /** The rectangle a mouse is dragging out to select, in world units. */
  protected marquee: { x0: number; y0: number; x1: number; y1: number; add: boolean } | null = null;

  /** Where another device changed this note: outlined over it, never part of it. */
  protected marks: ChangeOutlines | null = null;
  /** Spelling and grammar problems the checker found, and where their wavy lines go. */
  protected problems: TextProblem[] = [];
  protected squiggles: { id: string; kind: 'spelling' | 'grammar'; quads: number[][]; problem: TextProblem }[] = [];
  /** The problem last tapped, and where on screen, for the interface to offer fixes. */
  protected spellingTap: { problem: TextProblem; x: number; y: number } | null = null;
  /** Find in the note: what is looked for, where it was found, and which match is shown. */
  protected finding: { query: string; matches: FindMatch[]; current: number } | null = null;

  /** A guest who may only look: nothing on the board can be changed from here. */
  protected viewOnly = false;

  /** What a mouse resting on the page with Select in hand is over. */
  protected hoverId: string | null = null;

  /** The cursor last set on the page. */
  protected cursorCss = '';

  /** Where the mouse is over the page, in screen px; null when it is elsewhere. */
  protected lastMouse: { x: number; y: number } | null = null;

  /** When the right mouse button last went down: the context menu that follows is ours. */
  protected rightDownAt = 0;

  /** An empty spot clicked with Select: a second click there starts a text box. */
  protected lastEmptyClick = { x: 0, y: 0, t: 0 };

  /** Whether the context menu is about the selection or the paper. */
  protected menuOnObject = false;

  /** The look kept by "copy style". */
  protected copiedStyle: StylePatch | null = null;

  protected state: EngineState = {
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
    find: null,
  };

  protected listeners = new Set<() => void>();

  protected persistListeners = new Set<(kind: PersistKind) => void>();

  protected requestListeners = new Set<(req: EngineRequest) => void>();

  protected touchListeners = new Set<(r: TouchReport) => void>();

  /** On a live board: what this device is drawing right now, and where it points. */
  protected drawingListeners = new Set<(el: SceneElement | null) => void>();

  protected pointerListeners = new Set<(at: { x: number; y: number } | null) => void>();

  protected lastDrawing: SceneElement | null = null;

  /** Other people on a live board. */
  protected others: OtherPerson[] = [];

  protected lastTouch = { x: 0, y: 0, t: 0 };

  protected debugListener: ((d: DebugInfo) => void) | null = null;

  protected downIds = new Set<number>();

  protected sampleTimes: number[] = [];

  protected lastEvent = '–';

  // ── Implemented by the parts above; declared here so the parts below can call them ──

  protected abstract tapSelect(x: number, y: number, t: number): void;
  protected abstract tickTodoAt(x: number, y: number): boolean;
  abstract formatBlock(kind: BlockKind | 'plain'): void;
  abstract setCallout(patch: { icon?: CalloutIcon; tone?: CalloutTone }): void;
  protected abstract commit(patches: Patch[], keepTweens?: boolean): void;
  protected abstract hasFrameSelected(): boolean;
  protected abstract pickIds(hit: SceneElement): string[];
  protected abstract refreshFrame(): void;
  protected abstract request(req: EngineRequest): void;
  protected abstract select(ids: string[]): void;
  protected abstract selected(): SceneElement[];
  protected abstract commitEditing(): void;
  protected abstract layoutEditor(): void;
  protected abstract startEditing(
    el: TextElement | StickyElement | TableElement,
    isNew: boolean,
    cell?: [number, number],
  ): void;
  protected abstract applyTable(before: TableElement, after: TableElement): void;
  protected abstract editorCorners(
    el: TextElement | StickyElement | TableElement,
    cell?: [number, number],
  ): [number, number][];
  protected abstract fitTable(t: TableElement): TableElement;
  abstract insertTable(data: TableData, at?: { x: number; y: number }): TableElement | null;
  abstract nextCell(dr: number, dc: number): void;
  protected abstract onCellKey: (e: KeyboardEvent) => void;
  protected abstract tableInfo(els: SceneElement[]): SelectionInfo['table'];
  protected abstract tableInk(id: string): StrokeElement[];
  protected abstract tablePatches(original: TableElement, current: TableElement, inkBefore: StrokeElement[]): Patch[];
  protected abstract withTableInk(els: SceneElement[]): SceneElement[];
  abstract addPage(): void;
  protected abstract ghostAt(x: number, y: number): boolean;
  protected abstract growPages(): void;
  protected abstract headerAt(x: number, y: number): number | null;
  abstract pageRects(): Bounds[];
  protected abstract textSpot(x: number, y: number, fontSize: number): { x: number; y: number };
  protected abstract applyPageFit(): void;
  protected abstract atFit(setup: PageSetup, zoom: number, within?: number): boolean;
  protected abstract boxTargetTo(x: number, y: number): void;
  protected abstract drawBox(env: Omit<PaintEnv, 'paperDark'>): void;
  protected abstract fitOnPage<T extends SceneElement>(els: T[]): T[];
  protected abstract flipCamera(setup: PageSetup, i: number, zoom: number): Camera;
  protected abstract flipRect(setup: PageSetup, i: number): Bounds;
  protected abstract flipStart(setup: PageSetup, i: number): number;
  abstract goToPage(i: number): void;
  protected abstract measureBox(el: HTMLElement): BoxRect;
  protected abstract midX(): number;
  protected abstract onAPage(x: number, y: number): boolean;
  protected abstract pageCamera(setup: PageSetup, i: number): Camera;
  protected abstract pageFitZoom(setup: PageSetup): number;
  protected abstract pageInView(): { index: number; count: number } | null;
  protected abstract pageTotal(setup: PageSetup): number;
  protected abstract pages(): PageSetup | null;
  protected abstract pagesView(setup: PageSetup, cam: Camera, snap?: boolean): Camera;
  protected abstract settleOnPages(snap?: boolean): void;
  protected abstract spread(setup: PageSetup): boolean;
  protected abstract closeWords(): void;
  protected abstract finishTweens(ids?: string[]): void;
  protected abstract openMenu(x: number, y: number): void;
  protected abstract refitText(next: TextElement, was: TextElement): TextElement;
  protected abstract topmostAt(x: number, y: number): SceneElement | null;
  protected abstract capture(id: number): void;
  protected abstract hoverOutline(): Box | null;
  protected abstract sideHandles(): boolean | 'ew';
  protected abstract syncOrigin(): void;
  abstract turnBy(direction: 1 | -1): void;
  abstract fitContent(): void;
  abstract fitSelection(): void;
  protected abstract notePen(): void;
  abstract redo(): void;
  protected abstract report(r: TouchReport): void;
  abstract undo(): void;
  protected abstract withContents(els: SceneElement[]): SceneElement[];
  abstract zoomBy(factor: number): void;
  abstract zoomTo(zoom: number): void;
}
