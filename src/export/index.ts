import { canvasMeasure } from '../engine/text';
import type { Paper, SceneElement } from '../engine/types';
import { buildPdf } from './pdf';
import { canvasBlob, exportBounds, renderCanvas } from './raster';
import { buildSvg } from './svg';

export type ExportFormat = 'png' | 'pdf' | 'svg';

export const FORMATS: { value: ExportFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'pdf', label: 'PDF' },
  { value: 'svg', label: 'SVG' },
];

export const MIME: Record<ExportFormat, string> = {
  png: 'image/png',
  pdf: 'application/pdf',
  svg: 'image/svg+xml',
};

export interface ExportJob {
  elements: readonly SceneElement[];
  paper: Paper;
  withPaper: boolean;
  /** A decoded picture for an image element. */
  image(assetId: string): CanvasImageSource | null;
  /** The stored file behind an image element. */
  assetBlob(assetId: string): Promise<Blob | null>;
}

function dataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Turn a note, or part of one, into a file. Null when there is nothing on it to export. */
export async function exportNote(format: ExportFormat, job: ExportJob): Promise<Blob | null> {
  const bounds = exportBounds(job.elements);
  if (!bounds) return null;

  if (format === 'png') return canvasBlob(renderCanvas(job, bounds), 'image/png');

  if (format === 'pdf') {
    // JPEG has no transparency, so a PDF without the note's paper gets white paper.
    const source = job.withPaper
      ? job
      : { ...job, withPaper: true, paper: { color: '#ffffff', pattern: 'blank' as const } };
    const canvas = renderCanvas(source, bounds);
    const jpeg = new Uint8Array(await (await canvasBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
    const pdf = buildPdf(
      jpeg,
      canvas.width,
      canvas.height,
      bounds.maxX - bounds.minX,
      bounds.maxY - bounds.minY,
    );
    return new Blob([pdf as BlobPart], { type: MIME.pdf });
  }

  const hrefs = new Map<string, string>();
  for (const el of job.elements) {
    if (el.type !== 'image' || hrefs.has(el.assetId)) continue;
    const blob = await job.assetBlob(el.assetId);
    if (blob) hrefs.set(el.assetId, await dataUrl(blob));
  }
  const svg = buildSvg(
    {
      elements: job.elements,
      paper: job.paper,
      withPaper: job.withPaper,
      imageHref: (id) => hrefs.get(id) ?? null,
      measure: canvasMeasure,
    },
    bounds,
  );
  return new Blob([svg], { type: MIME.svg });
}

/** A title made safe to use as a file name on any system. */
export function fileName(title: string, extension: string): string {
  const base = title
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim();
  return `${base || 'Note'}.${extension}`;
}
