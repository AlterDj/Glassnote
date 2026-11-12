/** PDF pages cannot be larger than this many points on a side. */
const MAX_PAGE = 14_400;
/** CSS pixels to PDF points: 96 to the inch against 72. */
const PX_TO_PT = 0.75;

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
  const k = Math.min(PX_TO_PT, MAX_PAGE / Math.max(width, height));
  const pageW = +(width * k).toFixed(2);
  const pageH = +(height * k).toFixed(2);
  const content = `q ${pageW} 0 0 ${pageH} 0 0 cm /Im0 Do Q`;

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

  // The second line is a comment of high bytes, which marks the file as binary.
  push('%PDF-1.4\n%âãÏÓ\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  object(
    3,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW} ${pageH}] ` +
      '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>',
  );
  object(
    4,
    `<< /Type /XObject /Subtype /Image /Width ${pixelWidth} /Height ${pixelHeight} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`,
    jpeg,
  );
  object(5, `<< /Length ${content.length} >>`, enc.encode(content));

  const xref = length;
  push(`xref\n0 6\n0000000000 65535 f \n`);
  for (let id = 1; id <= 5; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
