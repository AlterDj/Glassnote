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

/**
 * Every reading in a response, best first, cleaned up and without repeats. Usually one
 * word; if a few words were written close enough to be taken as one, the reading keeps
 * the spaces between them.
 */
export function parseCandidates(data: unknown): string[] {
  if (!Array.isArray(data) || data[0] !== 'SUCCESS') return [];
  const first = Array.isArray(data[1]) ? data[1][0] : null;
  const candidates = Array.isArray(first) ? first[1] : null;
  if (!Array.isArray(candidates)) return [];
  const out: string[] = [];
  for (const c of candidates) {
    if (typeof c !== 'string') continue;
    const clean = c.trim().replace(/\s+/g, ' ');
    if (clean && !out.includes(clean)) out.push(clean);
  }
  return out;
}

/** The best reading in a response, or null if there is none. */
export function parseResponse(data: unknown): string | null {
  return parseCandidates(data)[0] ?? null;
}

// ── Choosing between languages ───────────────────────────────────────────────

/** Rank given to a reading that a language did not offer at all. */
const MISSING_RANK = 10;
/** Ranks in the language the line is in count more: ranking low there costs more. */
const PREFER_WEIGHT = 1.5;

export interface Reading {
  text: string;
  /** The language whose reader ranked it highest. */
  lang: LetterLang;
}

const trailing = /[.,;:!?)"'»“”]+$/;
const fold = (s: string) => s.toLocaleLowerCase('de');

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const up = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = up;
    }
  }
  return prev[b.length];
}

/**
 * A reading with any of My words spelled as the person spells them, or null if none of
 * its words is one of them. Readings of several words are matched word by word.
 */
function asMyWord(candidate: string, myWords: string[], fuzzy: boolean): string | null {
  const parts = candidate.split(' ');
  if (parts.length > 1) {
    let hit = false;
    const out = parts.map((part) => {
      const mine = asMyWordSingle(part, myWords, fuzzy);
      if (mine) hit = true;
      return mine ?? part;
    });
    return hit ? out.join(' ') : null;
  }
  return asMyWordSingle(candidate, myWords, fuzzy);
}

/** One word as the person spells it in My words, keeping any punctuation after it. */
function asMyWordSingle(candidate: string, myWords: string[], fuzzy: boolean): string | null {
  const punct = candidate.match(trailing)?.[0] ?? '';
  const bare = fold(candidate.slice(0, candidate.length - punct.length));
  if (!bare) return null;
  for (const w of myWords) if (fold(w) === bare) return w + punct;
  if (!fuzzy) return null;
  // A name one letter off ("Dhruw") is still the name, if it is long enough to be sure.
  for (const w of myWords) {
    if (w.length >= 4 && Math.abs(w.length - bare.length) <= 1 && editDistance(fold(w), bare) <= 1) {
      return w + punct;
    }
  }
  return null;
}

/**
 * Picks one reading from what each language's reader offered.
 *  1. A word from My words wins wherever it appears (names, terms, non-dictionary words).
 *  2. Otherwise readings are scored by their rank in every list, so a word both languages
 *     agree on beats one only a single language guessed; the language the line is in
 *     (`prefer`) counts a little more, which settles close calls.
 *  3. If the winner is one letter off a word in My words, it becomes that word.
 * `accept` filters out readings that cannot be drawn.
 */
export function resolveReading(
  lists: { lang: LetterLang; candidates: string[] }[],
  opts: { prefer: LetterLang; myWords: string[]; accept?: (text: string) => boolean },
): Reading | null {
  const accept = opts.accept ?? (() => true);
  const scores = new Map<string, { score: number; lang: LetterLang; best: number }>();
  for (const { lang, candidates } of lists) {
    candidates.forEach((text, rank) => {
      if (!scores.has(text)) scores.set(text, { score: 0, lang, best: rank });
      const s = scores.get(text)!;
      if (rank < s.best) {
        s.best = rank;
        s.lang = lang;
      }
    });
  }
  if (scores.size === 0) return null;
  for (const [text, s] of scores) {
    for (const { lang, candidates } of lists) {
      const rank = candidates.indexOf(text);
      const weight = lang === opts.prefer ? PREFER_WEIGHT : 1;
      s.score += (rank < 0 ? MISSING_RANK : rank) * weight;
    }
    // Ties go to the language the line is in.
    if (s.lang === opts.prefer) s.score -= 0.01;
  }
  const ranked = [...scores.entries()]
    .filter(([text]) => accept(text))
    .sort((a, b) => a[1].score - b[1].score);
  if (ranked.length === 0) return null;

  // 1. My words, exactly, anywhere in the readings, best scored first.
  for (const [text, s] of ranked) {
    const mine = asMyWord(text, opts.myWords, false);
    if (mine && accept(mine)) return { text: mine, lang: s.lang };
  }
  const [text, s] = ranked[0];
  // 3. One letter off a word in My words.
  const near = asMyWord(text, opts.myWords, true);
  if (near && accept(near)) return { text: near, lang: s.lang };
  return { text, lang: s.lang };
}

/**
 * Reads the word in each of `langs` at once and resolves one reading, or returns null if
 * no reader answered in time.
 */
export async function readWord(
  strokes: number[][],
  opts: {
    langs: LetterLang[];
    prefer: LetterLang;
    myWords: string[];
    context: string;
    zoom: number;
    accept?: (text: string) => boolean;
    fetcher?: typeof fetch;
  },
): Promise<Reading | null> {
  const lists = await Promise.all(
    opts.langs.map(async (lang) => ({
      lang,
      candidates: await fetchCandidates(strokes, { ...opts, lang }),
    })),
  );
  return resolveReading(lists, opts);
}

async function fetchCandidates(
  strokes: number[][],
  opts: { lang: LetterLang; context: string; zoom: number; fetcher?: typeof fetch },
): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const body = buildRequest(strokes, opts);
    body.requests[0].max_num_results = 8;
    const res = await (opts.fetcher ?? fetch)(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return [];
    return parseCandidates(await res.json());
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
