import { newId, type ImageElement } from './types';

/** Space between the pages of a document, in world units. */
export const PAGE_GAP = 28;

/**
 * The pages of a document as locked pictures in one column: centred on `cx`, the first
 * page's top edge at `top`. Locked, so they are written on rather than picked up.
 */
export function layoutPages(
  pages: readonly { assetId: string; width: number; height: number }[],
  cx: number,
  top: number,
): ImageElement[] {
  let y = top;
  return pages.map((page) => {
    const el: ImageElement = {
      id: newId(),
      type: 'image',
      assetId: page.assetId,
      cx,
      cy: y + page.height / 2,
      w: page.width,
      h: page.height,
      rotation: 0,
      locked: true,
    };
    y += page.height + PAGE_GAP;
    return el;
  });
}
