/**
 * What was copied, read either from a paste event or, when the browser allows it, straight
 * from the clipboard (phones have no paste key on a canvas).
 */

export interface Pasted {
  image: Blob | null;
  html?: string;
  text?: string;
}

/** What a paste event carries. */
export function fromPasteEvent(data: DataTransfer | null): Pasted {
  if (!data) return { image: null };
  let image: Blob | null = null;
  for (const file of data.files) if (file.type.startsWith('image/')) image = image ?? file;
  if (!image) {
    for (const item of data.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) image = image ?? item.getAsFile();
    }
  }
  return { image, html: data.getData('text/html') || undefined, text: data.getData('text/plain') || undefined };
}

/**
 * Read the clipboard. Throws when the browser does not let the page read it (no support,
 * or permission refused); the caller then offers a box to paste into instead.
 */
export async function readClipboard(): Promise<Pasted> {
  const clip = navigator.clipboard;
  if (clip?.read) {
    const out: Pasted = { image: null };
    for (const item of await clip.read()) {
      const pic = item.types.find((t) => t.startsWith('image/'));
      if (pic && !out.image) out.image = await item.getType(pic);
      if (!out.html && item.types.includes('text/html')) out.html = await (await item.getType('text/html')).text();
      if (!out.text && item.types.includes('text/plain')) out.text = await (await item.getType('text/plain')).text();
    }
    return out;
  }
  if (clip?.readText) return { image: null, text: await clip.readText() };
  throw new Error('This browser cannot read the clipboard');
}

/** The words in copied HTML, one line per paragraph or line break. */
export function htmlText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  doc.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, tr').forEach((el) => el.append('\n'));
  return (doc.body.textContent ?? '').replace(/[ \t]+\n/g, '\n').trim();
}

/** Whether anything usable was copied. */
export function isEmpty(p: Pasted): boolean {
  return !p.image && !p.html?.trim() && !p.text?.trim();
}
