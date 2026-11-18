import { unionBounds } from '../geometry';
import { activePages, pageRect } from '../pageSetup';
import type { Bounds } from '../types';
import type { Paper, SceneElement } from '../types';
import { fitBounds, type Camera } from '../viewport';
import { Renderer } from './renderer';

export const THUMB_WIDTH = 360;
export const THUMB_HEIGHT = 450;

/** The view a thumbnail shows: everything on the note, never enlarged past life size. */
export function thumbnailCamera(
  elements: readonly SceneElement[],
  width: number,
  height: number,
): Camera {
  const all = unionBounds(elements);
  if (!all) return { x: 0, y: 0, zoom: 1 };
  const pad = Math.round(width * 0.08);
  const w = all.maxX - all.minX;
  const h = all.maxY - all.minY;
  if (h / w > (height / width) * 1.6) {
    const zoom = Math.min(1, (width - pad * 2) / w);
    return { x: all.minX - pad / zoom, y: all.minY - pad / zoom, zoom };
  }
  return fitBounds(all, width, height, pad, 1);
}

/** Paint a small picture of a whole note, using the same renderer as the editor. */
export function renderThumbnail(
  elements: readonly SceneElement[],
  paper: Paper,
  image: (assetId: string) => CanvasImageSource | null,
  width = THUMB_WIDTH,
  height = THUMB_HEIGHT,
): HTMLCanvasElement {
  const setup = activePages(paper);
  if (setup) return renderPageThumb(elements, paper, pageRect(setup, 0), image, width, height);
  const canvas = document.createElement('canvas');
  const renderer = new Renderer(canvas, document.createElement('canvas'));
  renderer.resize(width, height, 1);
  renderer.drawScene(thumbnailCamera(elements, width, height), elements, paper, {
    image,
    editingId: null,
  });
  return canvas;
}

/** One page of a class-mode note, filling the picture across. */
export function renderPageThumb(
  elements: readonly SceneElement[],
  paper: Paper,
  page: Bounds,
  image: (assetId: string) => CanvasImageSource | null,
  width: number,
  height: number,
  dpr = Math.min(2, typeof devicePixelRatio === 'number' ? devicePixelRatio : 1),
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const renderer = new Renderer(canvas, document.createElement('canvas'));
  renderer.resize(width, height, dpr);
  const zoom = width / (page.maxX - page.minX);
  renderer.drawScene({ x: page.minX, y: page.minY, zoom }, elements, paper, { image, editingId: null });
  return canvas;
}
