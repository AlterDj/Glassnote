import { Arbiter } from './input/arbiter';
import { Renderer } from './render/renderer';
import { forgetMeasurements, TEXT_FONTS } from './text';
import { PRESS_SLOP } from './parts/shared';
import { ApiPart } from './parts/api';
export type { SelectionStyle, StylePatch } from './style';
export type {
  SelectionInfo,
  TableAction,
  TableData,
  EngineState,
  DebugInfo,
  PersistKind,
  EngineRequest,
  GestureConfig,
  TextDefaults,
  BarrelAction,
  StylusConfig,
  LettersConfig,
  TouchReport,
  TextSpot,
  TextProblem,
} from './engineTypes';

/**
 * The drawing surface. Owns the canvases, camera, scene and input; knows nothing
 * about React. The UI reads `getState()` and calls the public methods.
 */
export class Engine extends ApiPart {
  constructor(host: HTMLElement) {
    super(host);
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

  protected onFontsLoaded = (): void => {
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
}
