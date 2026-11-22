/** PDF pages cannot be larger than this many points on a side. */
const MAX_PAGE = 14_400;
/** CSS pixels to PDF points: 96 to the inch against 72. */
const PX_TO_PT = 0.75;

/** One page of a PDF: a JPEG filling it, and the page's size on the canvas in world units. */
export interface PdfPage {
  jpeg: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  width: number;
  height: number;
}

/**
 * A one-page PDF holding a JPEG picture that fills the page. Written by hand: the format
 * for this is tiny, and it keeps a PDF library out of the app.
 *
 * `width` and `height` are the picture's size on the canvas in world units; `pixelWidth`
 * and `pixelHeight` are the JPEG's own dimensions.
 */
export function buildPdf(
  jpeg: Uint8Array,
  pixelWidth: number,
  pixelHeight: number,
  width: number,
  height: number,
): Uint8Array {
  return buildPdfPages([{ jpeg, pixelWidth, pixelHeight, width, height }]);
}

/**
 * A PDF with one page per picture. World units are CSS pixels, so a class-mode A4 page
 * (793.7 × 1122.5) comes out at A4's true 595.3 × 841.9 points.
 */
export function buildPdfPages(pages: readonly PdfPage[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (chunk: string | Uint8Array) => {
    const bytes = typeof chunk === 'string' ? enc.encode(chunk) : chunk;
    parts.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string, stream?: Uint8Array) => {
    offsets[id] = length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
  };

  // Each page is three objects: the page, its picture and the drawing that places it.
  const pageId = (k: number) => 3 + k * 3;
  const count = pages.length;
  // The second line is a comment of high bytes, which marks the file as binary.
  push('%PDF-1.4\n%âãÏÓ\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, k) => `${pageId(k)} 0 R`).join(' ');
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${count} >>`);
  pages.forEach((pg, k) => {
    const scale = Math.min(PX_TO_PT, MAX_PAGE / Math.max(pg.width, pg.height));
    const pageW = +(pg.width * scale).toFixed(2);
    const pageH = +(pg.height * scale).toFixed(2);
    const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;
    const id = pageId(k);
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
        `/Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
    );
    object(
      id + 1,
      `<< /Type /XObject /Subtype /Image /Width ${pg.pixelWidth} /Height ${pg.pixelHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${pg.jpeg.length} >>`,
      pg.jpeg,
    );
    object(id + 2, `<< /Length ${content.length} >>`, enc.encode(content));
  });

  const size = 3 + count * 3;
  const xref = length;
  push(`xref\n0 ${size}\n0000000000 65535 f \n`);
  for (let id = 1; id < size; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
