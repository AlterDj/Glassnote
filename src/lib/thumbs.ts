import { renderThumbnail } from '@/engine/render/thumbnail';
import type { Paper, SceneElement } from '@/engine/types';
import { getAsset, loadNote, putThumb } from '@/lib/storage/db';

function toBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.82));
}

/** Draw and store the library picture for a note. Returns it, or null if it could not be made. */
export async function writeThumb(
  id: string,
  elements: readonly SceneElement[],
  paper: Paper,
  image: (assetId: string) => CanvasImageSource | null,
): Promise<Blob | null> {
  try {
    const blob = await toBlob(renderThumbnail(elements, paper, image));
    if (blob) await putThumb(id, blob);
    return blob;
  } catch (err) {
    console.error('Could not make the thumbnail', err);
    return null;
  }
}

/** Make the picture for a stored note that has none yet, loading its images from storage. */
export async function backfillThumb(id: string): Promise<Blob | null> {
  const note = await loadNote(id);
  if (!note) return null;
  const pictures = new Map<string, ImageBitmap>();
  for (const el of note.elements) {
    if (el.type !== 'image' || pictures.has(el.assetId)) continue;
    try {
      const blob = await getAsset(el.assetId);
      if (blob) pictures.set(el.assetId, await createImageBitmap(blob));
    } catch {
      // A picture that cannot be read is simply left out of the thumbnail.
    }
  }
  const blob = await writeThumb(id, note.elements, note.meta.paper, (a) => pictures.get(a) ?? null);
  for (const p of pictures.values()) p.close();
  return blob;
}
