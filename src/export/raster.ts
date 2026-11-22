import { unionBounds } from '../engine/geometry';
import { frameOf, frameRect, isFrame } from '../engine/frames';
import { Renderer } from '../engine/render/renderer';
import type { Bounds, Paper, SceneElement } from '../engine/types';

/** What an export is made from. */
export interface ExportSource {
  elements: readonly SceneElement[];
  paper: Paper;
  /** Draw the paper colour and pattern behind the ink. */
  withPaper: boolean;
  /** A decoded picture for an image element. */
  image(assetId: string): CanvasImageSource | null;
}

/** Blank margin around the content, in world units. */
export const EXPORT_MARGIN = 32;
/** Browsers refuse canvases much beyond this; phones sooner. */
const MAX_SIDE = 8192;
const MAX_PIXELS = 16_000_000;

/** The area an export covers: everything, plus a margin. Null when there is nothing to export. */
export function exportBounds(elements: readonly SceneElement[]): Bounds | null {
  // Frames and what is in them: exactly the frames, as they are cut.
  const frames = elements.filter(isFrame);
  if (frames.length && elements.every((el) => isFrame(el) || frameOf(el, frames))) {
    const rects = frames.map(frameRect);
    return {
      minX: Math.floor(Math.min(...rects.map((r) => r.minX))),
      minY: Math.floor(Math.min(...rects.map((r) => r.minY))),
      maxX: Math.ceil(Math.max(...rects.map((r) => r.maxX))),
      maxY: Math.ceil(Math.max(...rects.map((r) => r.maxY))),
    };
  }
  const b = unionBounds(elements);
  if (!b) return null;
  return {
    minX: Math.floor(b.minX - EXPORT_MARGIN),
    minY: Math.floor(b.minY - EXPORT_MARGIN),
    maxX: Math.ceil(b.maxX + EXPORT_MARGIN),
    maxY: Math.ceil(b.maxY + EXPORT_MARGIN),
  };
}

/** The largest pixel density, up to `wanted`, at which the area still fits in one canvas. */
export function exportScale(width: number, height: number, wanted = 3): number {
  return Math.min(
    wanted,
    MAX_SIDE / Math.max(width, height),
    Math.sqrt(MAX_PIXELS / (width * height)),
  );
}

/** Draw the whole export area onto a canvas with the same renderer the editor uses. */
export function renderCanvas(source: ExportSource, bounds: Bounds, wanted = 3): HTMLCanvasElement {
  const width = bounds.maxX - bounds.minX;
  const height = bounds.maxY - bounds.minY;
  const canvas = document.createElement('canvas');
  const renderer = new Renderer(canvas, document.createElement('canvas'), false);
  renderer.resize(width, height, exportScale(width, height, wanted));
  renderer.drawScene(
    { x: bounds.minX, y: bounds.minY, zoom: 1 },
    source.elements,
    source.paper,
    { image: source.image, editingId: null },
    !source.withPaper,
  );
  return canvas;
}

export function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be encoded'))),
      type,
      quality,
    ),
  );
}
