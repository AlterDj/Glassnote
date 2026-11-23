import type { SceneElement } from '@/engine/types';
import { getAsset } from '@/lib/storage/db';

/** Decoded pictures for a set of elements, loaded from storage. */
export interface Pictures {
  image(assetId: string): CanvasImageSource | null;
  /** Free the decoded pictures once they have been drawn. */
  close(): void;
}

/**
 * Decode every picture the elements show. `ready` supplies ones that are already decoded
 * (the open editor has them), so only the rest are read from storage.
 */
export async function loadPictures(
  elements: readonly SceneElement[],
  ready?: (assetId: string) => CanvasImageSource | null,
): Promise<Pictures> {
  const loaded = new Map<string, ImageBitmap>();
  for (const el of elements) {
    if (el.type !== 'image' || loaded.has(el.assetId) || ready?.(el.assetId)) continue;
    try {
      const blob = await getAsset(el.assetId);
      if (blob) loaded.set(el.assetId, await createImageBitmap(blob));
    } catch {
      // A picture that cannot be read is simply left out.
    }
  }
  return {
    image: (id) => ready?.(id) ?? loaded.get(id) ?? null,
    close: () => {
      for (const bitmap of loaded.values()) bitmap.close();
      loaded.clear();
    },
  };
}
