/**
 * Drives the real engine in happy-dom: a 2D canvas that draws nothing, a host of a given
 * size, and pointer events as a pen, a finger or a mouse would send them.
 *
 * Use it from a test file that starts with `// @vitest-environment happy-dom`.
 */
import { Engine } from '../engine';
import type { SceneElement } from '../types';

/** A 2D context that accepts every call and draws nothing; text is measured roughly. */
function stubContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const state: Record<string | symbol, unknown> = {
    canvas,
    font: '16px sans-serif',
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };
  const gradient = { addColorStop() {} };
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    measureText: (text: unknown) => {
      const size = Number(/(\d+(?:\.\d+)?)px/.exec(String(state.font))?.[1] ?? 16);
      const width = String(text).length * size * 0.55;
      return {
        width,
        actualBoundingBoxAscent: size * 0.8,
        actualBoundingBoxDescent: size * 0.2,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: width,
        fontBoundingBoxAscent: size * 0.9,
        fontBoundingBoxDescent: size * 0.25,
      };
    },
    getImageData: (_x: unknown, _y: unknown, w: unknown, h: unknown) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, Number(w) * Number(h) * 4)),
    }),
    createImageData: (w: unknown, h: unknown) => ({
      width: w,
      height: h,
      data: new Uint8ClampedArray(Math.max(1, Number(w) * Number(h) * 4)),
    }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => ({ setTransform() {} }),
    getTransform: () => new DOMMatrix(),
    getLineDash: () => [],
    isPointInPath: () => false,
    isPointInStroke: () => false,
  };
  return new Proxy(state, {
    get(target, key) {
      if (key in methods) return methods[key as string];
      if (key in target) return target[key];
      return () => undefined;
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

let installed = false;

/** Canvas, ResizeObserver and font stubs, once per test file. */
export function installDom(): void {
  if (installed) return;
  installed = true;
  const contexts = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    let ctx = contexts.get(this);
    if (!ctx) contexts.set(this, (ctx = stubContext(this)));
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  // The engine asks for its typefaces; here there are none to wait for.
  if (!document.fonts) {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: { addEventListener() {}, removeEventListener() {}, load: async () => [] },
    });
  }
  globalThis.Path2D ??= class {
    addPath() {}
    moveTo() {}
    lineTo() {}
    bezierCurveTo() {}
    quadraticCurveTo() {}
    arc() {}
    arcTo() {}
    ellipse() {}
    rect() {}
    roundRect() {}
    closePath() {}
  } as unknown as typeof Path2D;
  // Pointer capture is not implemented in happy-dom.
  Element.prototype.setPointerCapture ??= () => {};
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
}

export interface TestEngine {
  engine: Engine;
  host: HTMLDivElement;
  pen: PointerDriver;
  finger: PointerDriver;
  mouse: PointerDriver;
  /** Everything on the page now. */
  elements(): SceneElement[];
  /** Waits for timers and animation frames the engine has started. */
  settle(ms?: number): Promise<void>;
  destroy(): void;
}

export interface PointerDriver {
  down(x: number, y: number, extra?: Partial<PointerEventInit>): void;
  move(x: number, y: number, extra?: Partial<PointerEventInit>): void;
  up(x?: number, y?: number, extra?: Partial<PointerEventInit>): void;
  /** Down, through the points, and up. */
  stroke(points: [number, number][], extra?: Partial<PointerEventInit>): void;
  tap(x: number, y: number, extra?: Partial<PointerEventInit>): void;
}

let nextPointer = 10;

function driver(host: HTMLElement, pointerType: 'pen' | 'touch' | 'mouse'): PointerDriver {
  let id = 0;
  let last = { x: 0, y: 0 };
  const send = (type: string, x: number, y: number, extra: Partial<PointerEventInit> = {}) => {
    last = { x, y };
    const down = type === 'pointerdown' || type === 'pointermove';
    const e = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: id,
      pointerType,
      isPrimary: true,
      clientX: x,
      clientY: y,
      button: type === 'pointermove' ? -1 : 0,
      buttons: down ? 1 : 0,
      pressure: pointerType === 'pen' ? 0.5 : down ? 0.5 : 0,
      width: pointerType === 'touch' ? 20 : 1,
      height: pointerType === 'touch' ? 20 : 1,
      ...extra,
    });
    host.dispatchEvent(e);
  };
  const d: PointerDriver = {
    down(x, y, extra) {
      id = nextPointer++;
      send('pointerdown', x, y, extra);
    },
    move(x, y, extra) {
      send('pointermove', x, y, extra);
    },
    up(x = last.x, y = last.y, extra) {
      send('pointerup', x, y, { buttons: 0, pressure: 0, ...extra });
    },
    stroke(points, extra) {
      const [first, ...rest] = points;
      d.down(first[0], first[1], extra);
      for (const [x, y] of rest) d.move(x, y, extra);
      d.up(undefined, undefined, extra);
    },
    tap(x, y, extra) {
      d.down(x, y, extra);
      d.up(x, y, extra);
    },
  };
  return d;
}

/** A straight run of points from one place to another, a few px apart. */
export function line(x0: number, y0: number, x1: number, y1: number, steps = 12): [number, number][] {
  return Array.from({ length: steps + 1 }, (_, i) => [x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps]);
}

/** An engine on an 800 × 600 host, with drivers for each kind of pointer. */
export function makeEngine(width = 800, height = 600): TestEngine {
  installDom();
  const host = document.createElement('div');
  Object.defineProperty(host, 'clientWidth', { configurable: true, get: () => width });
  Object.defineProperty(host, 'clientHeight', { configurable: true, get: () => height });
  host.getBoundingClientRect = () =>
    ({ x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON() {} }) as DOMRect;
  document.body.appendChild(host);
  const engine = new Engine(host);
  return {
    engine,
    host,
    pen: driver(host, 'pen'),
    finger: driver(host, 'touch'),
    mouse: driver(host, 'mouse'),
    elements: () => engine.snapshot().elements,
    settle: (ms = 30) => new Promise((r) => setTimeout(r, ms)),
    destroy() {
      engine.destroy();
      host.remove();
    },
  };
}
