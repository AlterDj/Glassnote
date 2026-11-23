import type { Engine } from '@/engine/engine';
import { newId } from '@/engine/types';
import { putAsset } from '@/lib/storage/db';

/** Phone photos are far larger than a note needs; this keeps storage and redraws light. */
const MAX_SIDE = 2048;

/** Decode a picture, shrink it if it is huge, store it and place it on the canvas. */
export async function addImage(engine: Engine, source: Blob, at?: { x: number; y: number }): Promise<void> {
  const bitmap = await createImageBitmap(source);
  const k = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * k));
  const height = Math.max(1, Math.round(bitmap.height * k));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  // PNG keeps transparency (screenshots, diagrams); everything else is stored as JPEG.
  const type = source.type === 'image/png' ? 'image/png' : 'image/jpeg';
  const stored = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.9));

  const id = newId();
  if (stored) {
    try {
      await putAsset(id, stored);
    } catch (err) {
      // Storage is blocked: the picture still shows for this session, it just is not kept.
      console.error('Could not store the picture', err);
    }
  }
  engine.insertImage(id, canvas, width, height, at);
}

/** The first image among pasted or picked files, if there is one. */
export function firstImage(files: FileList | null | undefined): File | null {
  if (!files) return null;
  for (const file of files) if (file.type.startsWith('image/')) return file;
  return null;
}
