import { newId } from '../engine/types';
import { putAsset } from '../store/db';

/** How wide a page is placed on the note, in world units. */
export const PAGE_WIDTH = 760;
/** Pages are drawn at this many pixels per world unit: sharp when zoomed in, light to store. */
const PAGE_DENSITY = 1.6;
/** More pages than this would not fit in a phone's memory when exported or backed up. */
export const MAX_PAGES = 60;

export interface ImportedPage {
  assetId: string;
  width: number;
  height: number;
}

export interface ImportedPdf {
  pages: ImportedPage[];
  /** How many pages the document has; more than `pages.length` when it was cut short. */
  total: number;
}

/**
 * Draw each page of a PDF to a picture and store it. The reader is loaded only when a PDF
 * is first opened, and runs on the main thread so the app stays a single file.
 */
export async function importPdf(
  file: Blob,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportedPdf> {
  const pdfjs = await import('pdfjs-dist');
  const scope = globalThis as { pdfjsWorker?: unknown };
  scope.pdfjsWorker ??= await import('pdfjs-dist/build/pdf.worker.mjs');

  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // No separate decoder files are shipped; the built-in fallbacks are used instead.
    useWasm: false,
    useWorkerFetch: false,
  });
  const doc = await task.promise;
  try {
    const count = Math.min(doc.numPages, MAX_PAGES);
    const pages: ImportedPage[] = [];
    for (let i = 1; i <= count; i++) {
      onProgress?.(i - 1, count);
      const page = await doc.getPage(i);
      const natural = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (PAGE_WIDTH * PAGE_DENSITY) / natural.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d', { alpha: false })!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      page.cleanup();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.88),
      );
      // Free the pixels now rather than whenever the collector gets round to it.
      canvas.width = 0;
      canvas.height = 0;
      if (!blob) throw new Error(`Page ${i} could not be drawn`);
      const assetId = newId();
      await putAsset(assetId, blob);
      pages.push({
        assetId,
        width: PAGE_WIDTH,
        height: +(PAGE_WIDTH * (natural.height / natural.width)).toFixed(2),
      });
    }
    onProgress?.(count, count);
    return { pages, total: doc.numPages };
  } finally {
    void task.destroy();
  }
}

/** A sentence about how an import went, for the person. */
export function describePdf(result: ImportedPdf): string {
  const n = result.pages.length;
  const pages = n === 1 ? '1 page' : `${n} pages`;
  return result.total > n ? `Added the first ${pages} of ${result.total}` : `Added ${pages}`;
}
