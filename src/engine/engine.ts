import {
  hitElement,
  lassoHits,
  transformBox,
  transformElement,
  type Similarity,
} from './elements';
import { boundsOf, boxCorners, intersects, unionBounds } from './geometry';
import { History, Scene, type Patch } from './history';
import { layoutPages, PAGE_GAP } from './pages';
import {
  Arbiter,
  type CancelReason,
  type GestureDelta,
  type PointerDown,
  type PointerSample,
} from './input/arbiter';
import {
  applyTransform,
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
import { Renderer, type Cursor } from './render/renderer';
import { frameFor, handleAt, snapAngle, type Handle } from './select';
import { recognizeShape } from './shapes/recognize';
import {
  canvasMeasure,
  fitSticky,
  drawnSize,
  styleOf,
  TEXT_FONTS,
  type TextFont,
  LINE_HEIGHT,
  measureTextBox,
  STICKY_SIZE,
} from './text';
import { erasePartial, strokeHit } from './tools/eraser';
import {
  rulerSide,
  rulerZone,
  settleAngle,
  snapToEdge,
  turnRuler,
  type Ruler,
} from './tools/ruler';
import {
  isDarkColor,
  newId,
  type Box,
  type ImageElement,
  type Paper,
  type SceneElement,
  type ShapeElement,
  type StickyElement,
  type StrokeElement,
  type TextElement,
  type ToolConfig,
} from './types';
import { fitBounds, lerpCamera, panBy, screenToWorld, zoomAt, type Camera } from './viewport';

export interface SelectionInfo {
  count: number;
  locked: boolean;
  /** Only sticky notes are selected, so recolouring means the note's paper colour. */
  allSticky: boolean;
  /** Text boxes or notes are selected, so the font can be changed. */
  hasText: boolean;
  /** Text boxes (not only notes) are selected, so size and weight can be changed too. */
  hasTextBoxes: boolean;
}

export interface EngineState {
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  isEmpty: boolean;
  selection: SelectionInfo | null;
  /** Whether the ruler is lying on the screen. */
  ruler: boolean;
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
export type EngineRequest = 'use-lasso' | 'placed' | 'letters-offline' | 'pen-detected';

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
  | { kind: 'start'; x: number; y: number }
  | { kind: 'move'; x: number; y: number }
  | { kind: 'end' };

interface Transforming {
  mode: Handle;
  startX: number;
  startY: number;
  originals: SceneElement[];
  current: SceneElement[];
  frame0: Box;
  changed: boolean;
}

interface Editing {
  id: string;
  isNew: boolean;
  original: TextElement | StickyElement | null;
  textarea: HTMLTextAreaElement;
}

/**
 * The drawing surface. Owns the canvases, camera, scene and input; knows nothing
 * about React. The UI reads `getState()` and calls the public methods.
 */
export class Engine {
  private tool: ToolConfig = { type: 'pen', pen: 'fountain', color: AUTO_INK, size: 3 };
  private paper: Paper = DEFAULT_PAPER;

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
  private tweens = new Map<
    string,
    { from: number[] | null; to: StrokeElement; start: number; ms: number }
  >();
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
  };
  private heldTool: ToolConfig | null = null;
  /** The view before it moved out of the keyboard's way, and where it moved to. */
  private keyboardPan: { before: Camera; after: Camera } | null = null;
  private penButtons = 0;
  private hover: { x: number; y: number; r: number; color: string } | null = null;
  private hoverTimer: ReturnType<typeof setTimeout> | undefined;
  private tweenRaf = 0;
  private pressTimer: ReturnType<typeof setTimeout> | undefined;
  /** An eraser drag in progress: everything it has changed so far, and where it last was. */
  private erasing: { patches: Patch[]; x: number; y: number } | null = null;
  private cursor: Cursor | null = null;
  private shapeDraft: ShapeElement | null = null;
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

  private state: EngineState = {
    canUndo: false,
    canRedo: false,
    zoom: 1,
    isEmpty: true,
    selection: null,
    ruler: false,
  };
  private listeners = new Set<() => void>();
  private persistListeners = new Set<(kind: PersistKind) => void>();
  private requestListeners = new Set<(req: EngineRequest) => void>();

  private touchListeners = new Set<(r: TouchReport) => void>();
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
      strokeStart: (p) => this.strokeStart(p),
      strokeMove: (p) => this.strokeMove(p),
      strokeEnd: (p) => this.strokeEnd(p),
      strokeCancel: (reason) => this.strokeCancel(reason),
      gestureStart: () => this.gestureStart(),
      gestureChange: (g) => this.gestureChange(g),
      gestureEnd: (t) => this.gestureEnd(t),
      tap: (n) => this.tap(n),
    });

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
      void Promise.all(
        Object.values(TEXT_FONTS).map((f) => fonts.load(`400 16px ${f.family}`).catch(() => [])),
      ).then(this.onFontsLoaded);
    }

    this.resizeObserver = new ResizeObserver(() => this.measure());
    this.resizeObserver.observe(host);
    this.measure();
  }

  private onFontsLoaded = (): void => {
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
    this.stylus = config;
    this.arbiter.config.penOnly = config.auto && config.penSeen;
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
  selectedElements(): SceneElement[] {
    return this.selected();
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
    if (tool.type !== 'pen') this.closeWords();
    this.tool = tool;
    // A selection only makes sense while the lasso is in hand.
    if (tool.type !== 'lasso' && this.selection.length > 0) this.select([]);
  }

  setPaper(paper: Paper): void {
    this.paper = paper;
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.persist('meta');
    if (this.editing) this.layoutEditor();
  }

  undo(): void {
    if (this.busy()) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.undo(this.scene)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  redo(): void {
    if (this.busy()) return;
    this.commitEditing();
    this.finishTweens();
    this.closeWords();
    if (this.history.redo(this.scene)) {
      this.select([]);
      this.afterDocChange();
    }
  }

  /** Bring all content into view, or return to the origin if the note is empty. */
  fitContent(): void {
    const b = unionBounds(this.scene.elements);
    const target = b ? fitBounds(b, this.width, this.height) : { x: 0, y: 0, zoom: 1 };
    this.animateTo(target);
  }

  /** Put a picture in the middle of the view and select it, ready to move or resize. */
  insertImage(assetId: string, picture: CanvasImageSource, width: number, height: number): void {
    this.commitEditing();
    this.assets.set(assetId, picture);
    const viewW = this.width / this.camera.zoom;
    const viewH = this.height / this.camera.zoom;
    const k = Math.min(1, (viewW * 0.7) / width, (viewH * 0.6) / height);
    const el: ImageElement = {
      id: newId(),
      type: 'image',
      assetId,
      cx: this.camera.x + viewW / 2,
      cy: this.camera.y + viewH / 2,
      w: width * k,
      h: height * k,
      rotation: 0,
    };
    this.history.commit([this.scene.add(el)]);
    this.afterDocChange();
    this.select([el.id]);
    this.request('use-lasso');
  }

  // ── Selection actions ─────────────────────────────────────────────────────

  clearSelection(): void {
    this.select([]);
  }

  deleteSelection(): void {
    const patches: Patch[] = [];
    for (const el of this.selected()) {
      const p = this.scene.remove(el);
      if (p) patches.push(p);
    }
    this.select([]);
    this.commit(patches);
  }

  duplicateSelection(): void {
    const offset = 24 / this.camera.zoom;
    const move: Similarity = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: offset, dy: offset };
    const patches: Patch[] = [];
    const ids: string[] = [];
    for (const el of this.selected()) {
      const copy = { ...transformElement(el, move), id: newId(), locked: undefined };
      patches.push(this.scene.add(copy));
      ids.push(copy.id);
    }
    this.commit(patches);
    this.select(ids);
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

  setSelectionLocked(locked: boolean): void {
    this.updateSelected((el) => ({ ...el, locked: locked || undefined }));
  }

  /** Recolour the selection. Notes take paper colours; everything else takes ink colours. */
  recolorSelection(color: string): void {
    const stickies = this.state.selection?.allSticky ?? false;
    this.updateSelected((el) => {
      if (el.type === 'image') return el;
      if ((el.type === 'sticky') !== stickies) return el;
      return { ...el, color };
    });
  }

  /**
   * Change the font, weight or size of selected text and notes, as one undo step. Text
   * boxes are re-measured so they still fit their text, with the top-left corner kept.
   */
  setTextStyle(patch: { font?: TextFont; weight?: number; fontSize?: number }): void {
    this.updateSelected((el) => {
      if (el.type === 'sticky') return patch.font ? { ...el, font: patch.font } : el;
      if (el.type !== 'text') return el;
      const next: TextElement = { ...el, ...patch };
      const box = measureTextBox(next.text, next.fontSize, canvasMeasure, styleOf(next));
      const [left, top] = boxCorners(el)[0];
      const cos = Math.cos(el.rotation);
      const sin = Math.sin(el.rotation);
      return {
        ...next,
        w: box.w,
        h: box.h,
        cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
        cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
      };
    });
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
    this.selection = ids;
    this.refreshFrame();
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
    if (!keepTweens) this.finishTweens();
    this.history.commit(patches);
    this.afterDocChange();
  }

  private request(req: EngineRequest): void {
    for (const fn of this.requestListeners) fn(req);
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
    const env = {
      image: (id: string) => this.imageFor(id),
      editingId: this.editing?.id ?? null,
    };
    if (this.sceneDirty) {
      // Pictures drawn in this pass are stamped with it, so they are never the ones let go.
      this.useClock++;
      this.renderer.drawScene(this.camera, this.scene.elements, this.paper, env);
      this.sceneDirty = false;
    }
    if (this.liveDirty) {
      const locked = this.state.selection?.locked ?? false;
      this.renderer.drawLive(
        this.camera,
        {
          element: this.snapped ?? this.shapeDraft ?? this.live,
          cursor: this.cursor,
          lasso: this.lasso,
          frame: this.frame && !this.editing ? { box: this.frame, handles: !locked } : null,
          laser: this.laserLayer(),
          ruler: this.ruler,
          hover: this.hover,
        },
        this.paper,
        env,
      );
      this.liveDirty = false;
    }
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
      alpha:
        trail.endedAt === null
          ? 1
          : 1 - Math.min(1, Math.max(0, now - trail.endedAt - LASER_HOLD) / LASER_FADE),
    }));
  }

  /** Keep redrawing while any finished trail is still fading, then forget it. */
  private fadeLaser = (): void => {
    const now = performance.now();
    this.laser = this.laser.filter(
      (trail) => trail.endedAt === null || now - trail.endedAt < LASER_HOLD + LASER_FADE,
    );
    this.liveDirty = true;
    this.requestFrame();
    this.laserRaf = this.laser.some((trail) => trail.endedAt !== null)
      ? requestAnimationFrame(this.fadeLaser)
      : 0;
  };

  /** Where ink goes for a touch at this screen point: on the ruler's edge when drawing along it. */
  private inkPoint(x: number, y: number): { x: number; y: number } {
    const at = this.ruler && this.rulerEdge ? snapToEdge(this.ruler, this.rulerEdge, x, y) : { x, y };
    return screenToWorld(this.camera, at.x, at.y);
  }

  private setCamera(c: Camera): void {
    this.camera = c;
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    this.syncState();
    if (this.editing) this.layoutEditor();
  }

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
          }
        : null;
    const s = this.state;
    const sameSelection =
      s.selection?.count === selection?.count &&
      s.selection?.locked === selection?.locked &&
      s.selection?.allSticky === selection?.allSticky;
    const canUndo = this.history.canUndo;
    const canRedo = this.history.canRedo;
    const isEmpty = this.scene.elements.length === 0;
    if (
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
    };
    for (const fn of this.listeners) fn();
  }

  private persist(kind: PersistKind): void {
    for (const fn of this.persistListeners) fn(kind);
  }

  private afterDocChange(): void {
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
    this.downX = p.x;
    this.downY = p.y;
    this.rulerEdge = 0;
    this.lastTouch = { x: p.x, y: p.y, t: p.t };
    // The word in progress waits for this touch: it may be the next letter.
    clearTimeout(this.wordTimer);
    this.report({ kind: 'start', x: p.x, y: p.y });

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
        let handle = this.frame && !locked ? handleAt(this.frame, this.camera, p.x, p.y) : null;
        if (!handle) {
          // Pressing straight on a note, picture, text box or shape picks it up, so it can
          // be dragged in the same movement. Ink is left to the lasso loop, which has to be
          // able to start on top of writing.
          const hit = this.topmostAt(w.x, w.y);
          if (hit && !hit.locked && hit.type !== 'stroke') {
            this.select([hit.id]);
            handle = 'move';
          }
        }
        if (handle && this.frame) {
          const originals = this.selected();
          this.transforming = {
            mode: handle,
            startX: w.x,
            startY: w.y,
            originals,
            current: originals.slice(),
            frame0: this.frame,
            changed: false,
          };
        } else {
          this.lasso = [w.x, w.y];
          this.lassoLength = 0;
        }
        return;
      }

      case 'shape':
        this.shapeDraft = this.makeShape(tool.kind, w.x, w.y, w.x, w.y, tool.color, tool.size);
        this.armLongPress();
        return;

      case 'text':
      case 'sticky':
        // Placed on lift, so a pinch that starts here places nothing.
        return;

      case 'pen': {
        const at = this.inkPoint(p.x, p.y);
        this.builder = new StrokeBuilder(this.camera.zoom);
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
        if (!this.rulerEdge) this.armLongPress();
        this.liveDirty = true;
        this.requestFrame();
      }
    }
  }

  private strokeMove(p: PointerSample): void {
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

    if (this.shapeDraft && this.tool.type === 'shape') {
      const start = screenToWorld(this.camera, this.downX, this.downY);
      const t = this.tool;
      this.shapeDraft = {
        ...this.makeShape(t.kind, start.x, start.y, w.x, w.y, t.color, t.size),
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
    this.report({ kind: 'end' });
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

    if (this.transforming) {
      this.transformTo(w.x, w.y);
      const t = this.transforming;
      this.transforming = null;
      this.lastEvent = t.mode;
      if (t.mode === 'move' && Math.hypot(p.x - this.downX, p.y - this.downY) < TAP_SLOP) {
        // It never really went anywhere: a tap, not a drag. Put it back exactly and treat
        // it as a tap, so tapping twice still opens a note for typing.
        t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
        this.frame = t.frame0;
        this.sceneDirty = true;
        this.liveDirty = true;
        this.tapSelect(w.x, w.y, p.t);
        this.requestFrame();
        return;
      }
      if (t.changed) {
        this.commit(
          t.originals.map((before, i): Patch => ({ op: 'update', before, after: t.current[i] })),
        );
      }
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

    if (this.shapeDraft) {
      const draft = this.shapeDraft;
      this.shapeDraft = null;
      this.liveDirty = true;
      const big = Math.max(draft.w, draft.h) * this.camera.zoom >= 8;
      if (big) {
        this.lastEvent = draft.kind;
        this.commit([this.scene.add(draft)]);
      } else {
        this.requestFrame();
      }
      return;
    }

    if (this.tool.type === 'text' || this.tool.type === 'sticky') {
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
    const writing = !this.rulerEdge && isWriting(live.pen, live.points, this.camera.zoom);
    if (writing && (this.letters.on || this.neat !== 'off')) {
      this.addWritingStroke(live);
      return;
    }
    // A drawing, a ruled line or a highlight ends the line of writing.
    this.closeWords();
    this.commit([this.scene.add(live)]);
  }

  // ── Neat writing ──────────────────────────────────────────────────────────

  /**
   * A writing stroke lifts while neat writing or letters (or both) are on. With neat
   * writing it settles into a smooth line; either way it may finish the word before it.
   */
  private addWritingStroke(live: StrokeElement): void {
    let done = live;
    if (this.neat !== 'off') {
      this.lastEvent = 'neat stroke';
      const { from, to } = smoothStroke(live.points, this.neat, this.camera.zoom);
      done = { ...live, points: to };
      this.commit([this.scene.add(done)]);
      this.tween([{ from, to: done }], 110);
    } else {
      this.lastEvent = 'letter stroke';
      this.commit([this.scene.add(done)]);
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
      const target = this.paper.pattern === 'ruled' && k ? Math.round(lineBase / NEAT.ruleStep) * NEAT.ruleStep : lineBase;
      xHeight = Math.min(xHeight * 1.18, Math.max(xHeight * 0.85, xHeight + k * (lineX - xHeight)));
      baseline += k * (target - baseline);
      const prev = placed[placed.length - 1];
      const gaps = placed.slice(1).map((w, i) => w.minX - placed[i].maxX);
      const minGap = xHeight * 0.45;
      if (gaps.length && k) x += k * (prev.maxX + Math.max(minGap, median(gaps)) - x);
      x = Math.max(x, prev.maxX + minGap);
    } else if (this.paper.pattern === 'ruled' && k) {
      // The first word on a rule sets the line; it goes onto its rule.
      baseline = Math.round(baseline / NEAT.ruleStep) * NEAT.ruleStep;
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
      match: this.letters.matchStyle
        ? { slant: m.slant, width: (m.maxX - m.minX) * (xHeight / m.xHeight) }
        : undefined,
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
    if (this.neat === 'off') return;
    this.finishTweens(word.ids);
    const els = word.ids.map((id) => this.scene.byId(id));
    // Something in it was erased or changed meanwhile: leave it, and start afresh.
    if (els.some((el) => el?.type !== 'stroke')) {
      this.closeWords();
      return;
    }
    const strokes = els as StrokeElement[];
    const m = wordMetrics(strokes.map((el) => el.points));
    const t = polishLine([...word.line, m], {
      level: this.neat,
      ruled: this.paper.pattern === 'ruled',
    });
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

    if (this.transforming) {
      const t = this.transforming;
      this.transforming = null;
      t.current.forEach((el, i) => this.scene.replace(el, t.originals[i]));
      this.frame = t.frame0;
      this.sceneDirty = true;
    }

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
    // Locked things, such as the pages of a document, are for writing on, not picking up.
    if (!hit || hit.locked) return;
    this.arbiter.abandonStroke();
    this.lastEvent = 'long press';
    this.select([hit.id]);
    this.request('use-lasso');
  };

  private topmostAt(x: number, y: number): SceneElement | null {
    const tol = 10 / this.camera.zoom;
    const els = this.scene.elements;
    for (let i = els.length - 1; i >= 0; i--) {
      if (hitElement(els[i], x, y, tol)) return els[i];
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
  ): ShapeElement {
    const base = { id: newId(), type: 'shape' as const, kind, color, size };
    if (kind === 'line' || kind === 'arrow') {
      const length = Math.hypot(x1 - x0, y1 - y0);
      const angle = length > 0 ? snapAngle(Math.atan2(y1 - y0, x1 - x0)) : 0;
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
    const hit = this.topmostAt(x, y);
    if (!hit) {
      this.lastEvent = 'deselect';
      this.select([]);
      return;
    }
    const again = this.lastTap.id === hit.id && t - this.lastTap.t < DOUBLE_TAP_MS;
    this.lastTap = { id: hit.id, t };
    this.lastEvent = 'select';
    this.select([hit.id]);
    if (again && !hit.locked && (hit.type === 'text' || hit.type === 'sticky')) {
      this.startEditing(hit, false);
    }
  }

  private lassoSelect(loop: number[]): void {
    const ids = this.scene.elements
      .filter((el) => !el.locked && lassoHits(el, loop))
      .map((el) => el.id);
    this.lastEvent = `lasso (${ids.length})`;
    this.select(ids);
  }

  private transformTo(x: number, y: number): void {
    const t = this.transforming;
    if (!t) return;
    const o = t.frame0;
    let sim: Similarity;
    if (t.mode === 'move') {
      sim = { ox: 0, oy: 0, scale: 1, rotation: 0, dx: x - t.startX, dy: y - t.startY };
    } else if (t.mode === 'scale') {
      const from = Math.hypot(t.startX - o.cx, t.startY - o.cy) || 1;
      const scale = Math.max(0.05, Math.min(20, Math.hypot(x - o.cx, y - o.cy) / from));
      sim = { ox: o.cx, oy: o.cy, scale, rotation: 0, dx: 0, dy: 0 };
    } else {
      const turned =
        Math.atan2(y - o.cy, x - o.cx) - Math.atan2(t.startY - o.cy, t.startX - o.cx);
      const rotation = snapAngle(o.rotation + turned) - o.rotation;
      sim = { ox: o.cx, oy: o.cy, scale: 1, rotation, dx: 0, dy: 0 };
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
    if (tool.type !== 'text' && tool.type !== 'sticky') return;

    const hit = this.topmostAt(x, y);
    if (hit && hit.type === tool.type && !hit.locked) {
      this.startEditing(hit, false);
      return;
    }

    let el: TextElement | StickyElement;
    if (tool.type === 'sticky') {
      el = {
        id: newId(),
        type: 'sticky',
        cx: x,
        cy: y,
        w: STICKY_SIZE,
        h: STICKY_SIZE,
        rotation: 0,
        text: '',
        color: tool.color,
        font: tool.font,
      };
    } else {
      const box = measureTextBox('', tool.fontSize, canvasMeasure, { font: tool.font, weight: tool.weight });
      el = {
        id: newId(),
        type: 'text',
        cx: x + box.w / 2,
        cy: y,
        w: box.w,
        h: box.h,
        rotation: 0,
        text: '',
        color: tool.color,
        fontSize: tool.fontSize,
        font: tool.font,
        weight: tool.weight,
      };
    }
    this.scene.add(el);
    this.startEditing(el, true);
  }

  private startEditing(el: TextElement | StickyElement, isNew: boolean): void {
    this.commitEditing();
    const ta = document.createElement('textarea');
    ta.value = el.text;
    ta.setAttribute('aria-label', el.type === 'sticky' ? 'Sticky note text' : 'Text');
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
      whiteSpace: el.type === 'sticky' ? 'pre-wrap' : 'pre',
      overflowWrap: 'anywhere',
    });
    ta.addEventListener('input', this.onEditorInput);
    ta.addEventListener('blur', this.onEditorBlur);
    this.host.appendChild(ta);
    window.visualViewport?.addEventListener('resize', this.keepEditorVisible);
    window.addEventListener('resize', this.keepEditorVisible);

    this.editing = { id: el.id, isNew, original: isNew ? null : el, textarea: ta };
    this.layoutEditor();
    this.sceneDirty = true;
    this.liveDirty = true;
    this.requestFrame();
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(ta.value.length, ta.value.length);
  }

  private onEditorInput = (): void => {
    const ed = this.editing;
    const el = ed && this.scene.byId(ed.id);
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const text = ed.textarea.value;

    let next: TextElement | StickyElement;
    if (el.type === 'text') {
      // The box grows down and to the right; its top-left corner stays put.
      const box = measureTextBox(text, el.fontSize, canvasMeasure, styleOf(el));
      const [left, top] = boxCorners(el)[0];
      const cos = Math.cos(el.rotation);
      const sin = Math.sin(el.rotation);
      next = {
        ...el,
        text,
        w: box.w,
        h: box.h,
        cx: left + (box.w / 2) * cos - (box.h / 2) * sin,
        cy: top + (box.w / 2) * sin + (box.h / 2) * cos,
      };
    } else {
      next = { ...el, text };
    }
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
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const s = ed.textarea.style;
    const cam = this.camera;
    const dark = isDarkColor(this.paper.color);

    if (el.type === 'sticky') {
      const style = styleOf(el);
      const fit = fitSticky(el.text, el.w, el.h, canvasMeasure, style);
      s.width = `${el.w}px`;
      s.height = `${el.h}px`;
      s.padding = `${fit.pad}px`;
      s.fontSize = `${drawnSize(fit.fontSize, style)}px`;
      s.lineHeight = `${fit.fontSize * LINE_HEIGHT}px`;
      s.fontFamily = TEXT_FONTS[style.font].family;
      s.fontWeight = String(style.weight);
      s.color = 'rgba(27, 27, 31, 0.9)';
      s.caretColor = '#1b1b1f';
    } else {
      // A little spare width so the caret never forces a wrap.
      s.width = `${el.w + el.fontSize}px`;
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
    if (!ed || !el || (el.type !== 'text' && el.type !== 'sticky')) return;
    const vv = window.visualViewport;
    const hostTop = this.host.getBoundingClientRect().top;
    // The bottom of what can be seen, in the canvas's own pixels.
    const visible = (vv ? vv.offsetTop + vv.height : window.innerHeight) - hostTop;
    let bottom = -Infinity;
    for (const [, y] of boxCorners(el)) bottom = Math.max(bottom, (y - this.camera.y) * this.camera.zoom);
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
    window.visualViewport?.removeEventListener('resize', this.keepEditorVisible);
    window.removeEventListener('resize', this.keepEditorVisible);
    // The page moved only for the keyboard: put it back, unless the person moved it since.
    const pan = this.keyboardPan;
    this.keyboardPan = null;
    if (pan && this.camera.x === pan.after.x && this.camera.y === pan.after.y && this.camera.zoom === pan.after.zoom) {
      this.animateTo(pan.before, 260);
    }
    ed.textarea.removeEventListener('blur', this.onEditorBlur);
    ed.textarea.removeEventListener('input', this.onEditorInput);
    ed.textarea.remove();

    const el = this.scene.byId(ed.id);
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
        } else if (el.text !== ed.original.text) {
          this.history.commit([{ op: 'update', before: ed.original, after: el }]);
        }
      }
    }
    this.lastEvent = 'text';
    this.refreshFrame();
    this.afterDocChange();
    if (ed.isNew) this.request('placed');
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
    this.setCamera(zoomAt(panBy(this.camera, g.dx, g.dy), g.cx, g.cy, g.scale));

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
    if (recent && Math.hypot(this.vx, this.vy) > INERTIA_MIN_SPEED) this.startInertia();
    else this.persist('camera');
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

  private tap(fingers: number): void {
    this.lastEvent = `${fingers}-finger tap`;
    if (fingers !== 2 && fingers !== 3) return;
    if (fingers === 2) this.undo();
    else this.redo();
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
    if (this.editing) {
      // Touches inside the text field belong to it; a touch anywhere else finishes typing.
      if (e.target !== this.editing.textarea) this.commitEditing();
      return;
    }
    this.stopMotion();
    const { x, y } = this.local(e);

    if (e.pointerType === 'mouse') {
      if (e.button === 1 || (e.button === 0 && this.spaceHeld)) {
        e.preventDefault();
        this.mousePan = { id: e.pointerId, x, y };
        this.capture(e.pointerId);
        return;
      }
      if (e.button !== 0) return;
    }

    if (e.pointerType === 'pen') this.penDown(e);

    this.capture(e.pointerId);
    this.downIds.add(e.pointerId);
    const kind = e.pointerType === 'pen' ? 'pen' : e.pointerType === 'mouse' ? 'mouse' : 'touch';
    this.arbiter.down({
      id: e.pointerId,
      x,
      y,
      t: e.timeStamp,
      kind,
      contact: kind === 'touch' ? Math.max(e.width, e.height) : 0,
      pressure: realPressure(e),
    });
    this.reportDebug(e, 1);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      const { x, y } = this.local(e);
      this.setCamera(panBy(this.camera, x - this.mousePan.x, y - this.mousePan.y));
      this.mousePan.x = x;
      this.mousePan.y = y;
      return;
    }
    if (!this.downIds.has(e.pointerId)) {
      if (e.pointerType === 'pen') this.penHover(e);
      return;
    }

    // The screen samples touch faster than frames are delivered; coalesced events
    // carry every intermediate sample, which keeps fast strokes smooth.
    const coalesced = e.getCoalescedEvents?.();
    const events = coalesced && coalesced.length > 0 ? coalesced : [e];
    for (const ev of events) {
      const { x, y } = this.local(ev);
      this.arbiter.move({ id: e.pointerId, x, y, t: ev.timeStamp, pressure: realPressure(ev) });
    }
    this.reportDebug(e, events.length);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      this.persist('camera');
      return;
    }
    if (!this.downIds.delete(e.pointerId)) return;
    const { x, y } = this.local(e);
    this.arbiter.up({ id: e.pointerId, x, y, t: e.timeStamp, pressure: realPressure(e) });
    if (e.pointerType === 'pen') this.penUp();
    this.reportDebug(e, 0);
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.mousePan && e.pointerId === this.mousePan.id) {
      this.mousePan = null;
      return;
    }
    if (!this.downIds.delete(e.pointerId)) return;
    this.lastEvent = 'touch taken by system';
    this.arbiter.cancel(e.pointerId, e.timeStamp);
    if (e.pointerType === 'pen') this.penUp();
    this.reportDebug(e, 0);
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (e.pointerType === 'pen') this.clearHover();
  };

  // ── Active pens ───────────────────────────────────────────────────────────

  /**
   * A pen touches down. The first one switches the page to pen mode. The eraser end, or
   * the side button, picks a different tool for just this stroke.
   */
  private penDown(e: PointerEvent): void {
    this.clearHover();
    this.penButtons = e.buttons;
    if (this.stylus.auto && !this.arbiter.config.penOnly) {
      this.arbiter.config.penOnly = true;
      this.request('pen-detected');
    }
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
    if (e.ctrlKey || e.metaKey) {
      // Trackpad pinch arrives as ctrl+wheel.
      this.setCamera(zoomAt(this.camera, x, y, Math.exp(-e.deltaY * 0.01)));
    } else {
      this.setCamera(panBy(this.camera, -e.deltaX, -e.deltaY));
    }
    this.persist('camera');
  };

  private onContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.editing) {
      if (e.key === 'Escape') this.commitEditing();
      return;
    }
    // Typing in a control elsewhere on the page is not a canvas shortcut.
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;

    if (e.code === 'Space') {
      this.spaceHeld = true;
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection.length > 0) {
      e.preventDefault();
      if (!this.state.selection?.locked) this.deleteSelection();
      return;
    }
    if (!(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
    } else if (key === 'y') {
      e.preventDefault();
      this.redo();
    } else if (key === 'd' && this.selection.length > 0) {
      e.preventDefault();
      this.duplicateSelection();
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') this.spaceHeld = false;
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
  return e.pointerType === 'pen' && e.pressure > 0 ? e.pressure : undefined;
}
