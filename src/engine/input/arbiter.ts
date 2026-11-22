/**
 * Decides what each touch means. A mesh-tip stylus is indistinguishable from a
 * finger, so intent has to be inferred from timing and movement:
 *
 *  - one touch                         → draw
 *  - two touches landing together      → pan / zoom (or a tap: 2 = undo, 3 = redo)
 *  - touch landing while a stroke is
 *    well under way                    → palm, ignored
 *  - touch landing while the first has
 *    been resting still                → the first was a resting hand; the new one draws
 *
 * Three or more fingers never move the page: they are commands. A quick move of all of
 * them in one direction is a swipe, reported when they lift; standing still, a tap.
 *
 * With an active pen (`penOnly`), none of that guessing is needed: the pen (or a mouse)
 * draws and fingers only move the page: one finger pans, two pinch, two or three tap to
 * undo/redo.
 *
 * Pure state machine: no DOM, no timers, so it can be unit-tested.
 */

export type PointerKind = 'touch' | 'pen' | 'mouse';

export interface PointerSample {
  id: number;
  x: number;
  y: number;
  /** Milliseconds, monotonic. */
  t: number;
  /** Real pressure 0–1 when the hardware reports it (active pens only). */
  pressure?: number;
}

export interface PointerDown extends PointerSample {
  kind: PointerKind;
  /** Largest contact dimension in CSS px; 0 when unknown. */
  contact: number;
}

export interface GestureDelta {
  dx: number;
  dy: number;
  scale: number;
  cx: number;
  cy: number;
  /** How far the first two fingers have twisted since the last change, in radians. */
  rotation: number;
  t: number;
}

/**
 * Why a stroke was abandoned: it became a pinch/pan, the touch turned out to be a resting
 * hand, it was a long motionless press, or the system took the touch away.
 */
export type CancelReason = 'gesture' | 'hand' | 'held' | 'system';

export interface ArbiterHandlers {
  strokeStart(p: PointerDown): void;
  strokeMove(p: PointerSample): void;
  strokeEnd(p: PointerSample): void;
  strokeCancel(reason: CancelReason): void;
  gestureStart(): void;
  gestureChange(g: GestureDelta): void;
  gestureEnd(t: number): void;
  /** A tap; `x`, `y` is where the first finger touched. */
  tap(fingers: number, x?: number, y?: number): void;
  /** Three or more fingers moved quickly one way together; reported as they lift. */
  swipe?(fingers: number, dir: SwipeDirection, cx: number, cy: number): void;
}

export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export interface ArbiterConfig {
  /** A second touch this soon after the first (and before it has moved far) means pinch/pan. */
  tentativeMs: number;
  tentativeTravel: number;
  /** A touch that has moved less than this is "resting still". */
  stillTravel: number;
  /** Multi-finger tap: max duration (first touch down to last touch up) for two fingers. */
  tapMs: number;
  /** Extra time allowed per finger beyond two; more fingers land and lift less neatly. */
  tapExtraMsPerFinger: number;
  /** Max movement per finger for a two-finger tap; also the distance at which a pan begins. */
  tapSlop: number;
  /** The same, once three or more fingers are involved. */
  tapSlopMulti: number;
  /** A still touch held this long is not ink (reserved for long-press). */
  longPressMs: number;
  /** Touches with a contact patch at least this large are palms. 0 disables the check. */
  palmContact: number;
  /** An active pen is in use: only it draws, and fingers pan and zoom. */
  penOnly: boolean;
  /** In pen mode, a touch this soon after the pen hovered nearby is the hand holding it. */
  hoverPalmMs: number;
  /**
   * In pen mode, whether a finger landing here should take hold of something (a selected
   * object or one of its handles) instead of moving the page.
   */
  fingerGrab?: (x: number, y: number) => boolean;
  /** A swipe moves the fingers' centre at least this far (px)… */
  swipeDist: number;
  /** …within this long (ms). */
  swipeMs: number;
}

export const DEFAULT_ARBITER_CONFIG: ArbiterConfig = {
  tentativeMs: 150,
  tentativeTravel: 30,
  stillTravel: 8,
  tapMs: 300,
  tapExtraMsPerFinger: 150,
  tapSlop: 12,
  tapSlopMulti: 22,
  longPressMs: 500,
  palmContact: 90,
  penOnly: false,
  hoverPalmMs: 400,
  swipeDist: 70,
  swipeMs: 600,
};

export type ArbiterMode = 'idle' | 'stroke' | 'gesture' | 'settle';

interface Finger {
  x: number;
  y: number;
  startX: number;
  startY: number;
}

interface ActiveStroke {
  id: number;
  startT: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  travel: number;
}

export class Arbiter {
  mode: ArbiterMode = 'idle';
  config: ArbiterConfig;

  private ignored = new Set<number>();
  private stroke: ActiveStroke | null = null;
  private fingers = new Map<number, Finger>();
  private gestureStartT = 0;
  /** Where the first finger of a tap candidate touched. */
  private tapAt = { x: 0, y: 0 };
  /** How many fingers have taken part in the current tap candidate. */
  private tapCount = 0;
  private active = false;
  private tapOk = false;
  private prevCx = 0;
  private prevCy = 0;
  private prevSpread = 0;
  private prevAngle = 0;
  private lastHoverT = -Infinity;
  /** Three or more fingers: where their centre started, and where it is now. */
  private command: {
    t: number;
    fingers: number;
    cx: number;
    cy: number;
    spread: number;
    lastCx: number;
    lastCy: number;
    lastSpread: number;
    /** Judged at the first lift, while every finger is still counted; fired at the last. */
    swipe: SwipeDirection | null;
    judged: boolean;
  } | null = null;

  constructor(
    private h: ArbiterHandlers,
    config: Partial<ArbiterConfig> = {},
  ) {
    this.config = { ...DEFAULT_ARBITER_CONFIG, ...config };
  }

  /** The pen is hovering over the screen; a hand may be about to land. */
  penHover(t: number): void {
    this.lastHoverT = t;
  }

  down(p: PointerDown): void {
    if (this.ignored.has(p.id) || this.fingers.has(p.id) || this.stroke?.id === p.id) return;
    const cfg = this.config;

    if (p.kind === 'touch' && cfg.palmContact > 0 && p.contact >= cfg.palmContact) {
      this.ignored.add(p.id);
      return;
    }

    if (cfg.penOnly) {
      // A mouse is as precise as the pen: it uses the tool in hand too, never pans.
      if (p.kind === 'pen' || p.kind === 'mouse') {
        if (this.mode === 'stroke') return;
        // The pen wins: whatever the fingers were doing stops, and it draws.
        if (this.mode === 'gesture' || this.mode === 'settle') {
          if (this.active) this.h.gestureEnd(p.t);
          for (const id of this.fingers.keys()) this.ignored.add(id);
          this.fingers.clear();
          this.active = false;
          this.tapOk = false;
          this.command = null;
        }
        this.beginStroke(p);
        return;
      }
      // A finger: never ink. Ignored while the pen writes or has just hovered nearby.
      if (this.mode === 'stroke' || p.t - this.lastHoverT < cfg.hoverPalmMs) {
        this.ignored.add(p.id);
        return;
      }
      if (this.mode === 'idle') {
        // A finger on the selection moves, resizes or turns it, as the lasso would.
        if (cfg.fingerGrab?.(p.x, p.y)) {
          this.beginStroke(p);
          return;
        }
        this.fingers.clear();
        this.fingers.set(p.id, { x: p.x, y: p.y, startX: p.x, startY: p.y });
        this.mode = 'gesture';
        this.gestureStartT = p.t;
        this.tapAt = { x: p.x, y: p.y };
        this.tapCount = 1;
        this.active = false;
        this.tapOk = true;
        return;
      }
    }

    switch (this.mode) {
      case 'idle':
        this.beginStroke(p);
        break;

      case 'stroke': {
        const s = this.stroke!;
        const elapsed = p.t - s.startT;
        if (elapsed < cfg.tentativeMs && s.travel < cfg.tentativeTravel) {
          // Both landed together: it was never a stroke.
          this.h.strokeCancel('gesture');
          this.stroke = null;
          this.fingers.clear();
          this.fingers.set(s.id, { x: s.x, y: s.y, startX: s.x, startY: s.y });
          this.fingers.set(p.id, { x: p.x, y: p.y, startX: p.x, startY: p.y });
          this.mode = 'gesture';
          this.gestureStartT = s.startT;
          this.tapCount = 2;
          this.active = false;
          this.tapOk = true;
        } else if (s.travel < cfg.stillTravel) {
          // The first touch has just been sitting there: a resting hand, not a pen.
          this.h.strokeCancel('hand');
          this.ignored.add(s.id);
          this.stroke = null;
          this.beginStroke(p);
        } else {
          // Writing is under way; whatever just landed is a palm.
          this.ignored.add(p.id);
        }
        break;
      }

      case 'gesture':
        this.fingers.set(p.id, { x: p.x, y: p.y, startX: p.x, startY: p.y });
        this.tapCount++;
        this.rebaseline();
        this.joinCommand(p.t);
        break;

      case 'settle':
        this.fingers.set(p.id, { x: p.x, y: p.y, startX: p.x, startY: p.y });
        this.mode = 'gesture';
        this.active = false;
        if (this.tapOk) {
          // Nothing has moved yet, so this is a late finger joining a tap whose first
          // finger already lifted. It still counts.
          this.tapCount++;
        } else {
          // A finger came back after a pinch: carry on gesturing from where things are.
          for (const f of this.fingers.values()) {
            f.startX = f.x;
            f.startY = f.y;
          }
        }
        this.joinCommand(p.t);
        break;
    }
  }

  move(p: PointerSample): void {
    if (this.ignored.has(p.id)) return;

    if (this.mode === 'stroke' && this.stroke && this.stroke.id === p.id) {
      const s = this.stroke;
      s.x = p.x;
      s.y = p.y;
      s.travel = Math.max(s.travel, Math.hypot(p.x - s.startX, p.y - s.startY));
      this.h.strokeMove(p);
      return;
    }

    const f = this.fingers.get(p.id);
    if (!f) return;
    f.x = p.x;
    f.y = p.y;
    const slop = this.tapCount >= 3 ? this.config.tapSlopMulti : this.config.tapSlop;
    const moved = Math.hypot(f.x - f.startX, f.y - f.startY) >= slop;

    // Three or more fingers: follow their centre for a swipe, and never move the page.
    const cmd = this.command;
    if (cmd) {
      if (moved) this.tapOk = false;
      if (!cmd.judged && this.fingers.size >= cmd.fingers) {
        const m = this.measure();
        cmd.lastCx = m.cx;
        cmd.lastCy = m.cy;
        cmd.lastSpread = m.spread;
      }
      return;
    }
    if (this.mode !== 'gesture') {
      if (moved) this.tapOk = false;
      return;
    }

    if (!this.active) {
      if (!moved) return;
      this.active = true;
      this.tapOk = false;
      this.rebaseline();
      this.h.gestureStart();
      return;
    }

    const m = this.measure();
    const scale = this.prevSpread > 8 && m.spread > 8 ? m.spread / this.prevSpread : 1;
    let rotation = m.angle - this.prevAngle;
    if (rotation > Math.PI) rotation -= Math.PI * 2;
    else if (rotation < -Math.PI) rotation += Math.PI * 2;
    this.h.gestureChange({
      dx: m.cx - this.prevCx,
      dy: m.cy - this.prevCy,
      scale,
      cx: m.cx,
      cy: m.cy,
      rotation,
      t: p.t,
    });
    this.prevCx = m.cx;
    this.prevCy = m.cy;
    this.prevSpread = m.spread;
    this.prevAngle = m.angle;
  }

  up(p: PointerSample): void {
    if (this.ignored.delete(p.id)) return;

    if (this.mode === 'stroke' && this.stroke && this.stroke.id === p.id) {
      const s = this.stroke;
      this.stroke = null;
      this.mode = 'idle';
      const heldStill = p.t - s.startT >= this.config.longPressMs && s.travel < this.config.stillTravel;
      if (heldStill) this.h.strokeCancel('held');
      else this.h.strokeEnd(p);
      return;
    }

    if (!this.fingers.delete(p.id)) return;
    this.liftFinger(p.t, true);
  }

  cancel(id: number, t: number): void {
    if (this.ignored.delete(id)) return;

    if (this.mode === 'stroke' && this.stroke && this.stroke.id === id) {
      this.stroke = null;
      this.mode = 'idle';
      this.h.strokeCancel('system');
      return;
    }

    if (!this.fingers.delete(id)) return;
    this.liftFinger(t, false);
  }

  /** How far the drawing touch has strayed from where it landed, in screen px. */
  get strokeTravel(): number {
    return this.stroke ? this.stroke.travel : 0;
  }

  /**
   * Give up on the stroke in progress because a long press turned out to mean something
   * else. The touch is ignored until it lifts.
   */
  abandonStroke(): void {
    if (this.mode !== 'stroke' || !this.stroke) return;
    this.ignored.add(this.stroke.id);
    this.stroke = null;
    this.mode = 'idle';
    this.h.strokeCancel('held');
  }

  private liftFinger(t: number, allowTap: boolean): void {
    if (!allowTap) this.tapOk = false;
    const cmd = this.command;
    if (cmd && !cmd.judged) {
      cmd.judged = true;
      cmd.swipe = allowTap ? this.judgeSwipe(cmd, t) : null;
    }
    if (this.mode === 'gesture') {
      if (this.active) this.h.gestureEnd(t);
      this.active = false;
      this.mode = 'settle';
    }
    if (this.fingers.size === 0) {
      const cfg = this.config;
      const limit = cfg.tapMs + Math.max(0, this.tapCount - 2) * cfg.tapExtraMsPerFinger;
      const tapped = this.tapOk && t - this.gestureStartT <= limit;
      this.tapOk = false;
      this.mode = 'idle';
      this.command = null;
      if (cmd?.swipe) this.h.swipe?.(cmd.fingers, cmd.swipe, cmd.lastCx, cmd.lastCy);
      else if (tapped) this.h.tap(this.tapCount, this.tapAt.x, this.tapAt.y);
    }
  }

  /** A third finger (or more) turns the gesture into a command: any pan in progress ends. */
  private joinCommand(t: number): void {
    if (this.fingers.size < 3) return;
    const m = this.measure();
    if (this.command) {
      // Another finger joined: count from here, with all of them.
      Object.assign(this.command, { fingers: this.fingers.size, cx: m.cx, cy: m.cy, spread: m.spread });
      Object.assign(this.command, { lastCx: m.cx, lastCy: m.cy, lastSpread: m.spread });
      return;
    }
    if (this.active) this.h.gestureEnd(t);
    this.active = false;
    this.command = {
      t,
      fingers: this.fingers.size,
      cx: m.cx,
      cy: m.cy,
      spread: m.spread,
      lastCx: m.cx,
      lastCy: m.cy,
      lastSpread: m.spread,
      swipe: null,
      judged: false,
    };
  }

  /** Quick, far, mostly along one axis, and not a pinch: a swipe that way. */
  private judgeSwipe(cmd: NonNullable<Arbiter['command']>, t: number): SwipeDirection | null {
    const cfg = this.config;
    const dx = cmd.lastCx - cmd.cx;
    const dy = cmd.lastCy - cmd.cy;
    const dist = Math.hypot(dx, dy);
    if (dist < cfg.swipeDist || t - cmd.t > cfg.swipeMs) return null;
    if (cmd.spread > 8 && Math.abs(cmd.lastSpread / cmd.spread - 1) > 0.3) return null;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    if (Math.max(ax, ay) < Math.min(ax, ay) * 2) return null;
    if (ax > ay) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  private beginStroke(p: PointerDown): void {
    this.stroke = { id: p.id, startT: p.t, startX: p.x, startY: p.y, x: p.x, y: p.y, travel: 0 };
    this.mode = 'stroke';
    this.h.strokeStart(p);
  }

  private measure() {
    let cx = 0;
    let cy = 0;
    const n = this.fingers.size;
    for (const f of this.fingers.values()) {
      cx += f.x;
      cy += f.y;
    }
    cx /= n;
    cy /= n;
    let spread = 0;
    for (const f of this.fingers.values()) spread += Math.hypot(f.x - cx, f.y - cy);
    spread /= n;
    // The direction from the first finger to the second; meaningless with fewer than two.
    const [a, b] = [...this.fingers.values()];
    const angle = a && b ? Math.atan2(b.y - a.y, b.x - a.x) : 0;
    return { cx, cy, spread, angle };
  }

  private rebaseline(): void {
    const m = this.measure();
    this.prevCx = m.cx;
    this.prevCy = m.cy;
    this.prevSpread = m.spread;
    this.prevAngle = m.angle;
  }
}
