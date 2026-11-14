/**
 * Reads one handwritten word with Google's handwriting service (the one behind Google
 * Input Tools). Only the word's stroke coordinates are sent: never the note, its title,
 * other writing or pictures. The service is unofficial and may change; every failure
 * simply leaves the writing as ink.
 */

export type LetterLang = 'en' | 'de';

const ENDPOINT = 'https://inputtools.google.com/request?ime=handwriting&app=glassnote&cs=1&oe=UTF-8';
const TIMEOUT_MS = 2500;

export interface InkRequest {
  options: string;
  requests: {
    writing_guide: { writing_area_width: number; writing_area_height: number };
    ink: [number[], number[], number[]][];
    language: LetterLang;
    max_num_results: number;
    max_completions: number;
    pre_context: string;
  }[];
}

/**
 * The request for a word: its strokes moved to start near 0, 0, in screen-sized units
 * (the service is tuned for writing at roughly finger size).
 */
export function buildRequest(
  strokes: number[][],
  opts: { lang: LetterLang; context: string; zoom: number },
): InkRequest {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pts of strokes) {
    for (let i = 0; i < pts.length; i += 3) {
      minX = Math.min(minX, pts[i]);
      maxX = Math.max(maxX, pts[i]);
      minY = Math.min(minY, pts[i + 1]);
      maxY = Math.max(maxY, pts[i + 1]);
    }
  }
  const z = opts.zoom;
  const ink = strokes.map((pts): [number[], number[], number[]] => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < pts.length; i += 3) {
      xs.push(Math.round((pts[i] - minX) * z));
      ys.push(Math.round((pts[i + 1] - minY) * z));
    }
    return [xs, ys, []];
  });
  return {
    options: 'enable_pre_space',
    requests: [
      {
        writing_guide: {
          writing_area_width: Math.max(1, Math.round((maxX - minX) * z)),
          writing_area_height: Math.max(1, Math.round((maxY - minY) * z)),
        },
        ink,
        language: opts.lang,
        max_num_results: 3,
        max_completions: 0,
        // The words before it on the line: helps the reader with sentences and compounds.
        pre_context: opts.context.slice(-40),
      },
    ],
  };
}

/** The best reading in a response, or null if there is none. */
export function parseResponse(data: unknown): string | null {
  if (!Array.isArray(data) || data[0] !== 'SUCCESS') return null;
  const first = Array.isArray(data[1]) ? data[1][0] : null;
  const candidates = Array.isArray(first) ? first[1] : null;
  if (!Array.isArray(candidates)) return null;
  const best = candidates.find((c): c is string => typeof c === 'string' && c.trim() !== '');
  // One word in, one word out: a reading with spaces would no longer fit where it was written.
  return best ? best.trim().replace(/\s+/g, '') : null;
}

/** Reads the word, or returns null if it could not be read in time. */
export async function recognizeWord(
  strokes: number[][],
  opts: { lang: LetterLang; context: string; zoom: number; fetcher?: typeof fetch },
): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await (opts.fetcher ?? fetch)(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(buildRequest(strokes, opts)),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return parseResponse(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
