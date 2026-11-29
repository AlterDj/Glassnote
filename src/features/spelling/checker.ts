import type { Linter } from 'harper.js';
import { create } from 'zustand';
import type { SpellingSetting } from '@/features/settings';

/**
 * The spelling and grammar checker: Harper (writewithharper.com), run offline in its own
 * worker so typing never waits for it. It is about 20 MB, so it is fetched only once
 * checking is turned on, then kept by the offline cache.
 */

/** A problem in a piece of text: characters [start, end), in JavaScript's own counting. */
export interface Found {
  start: number;
  end: number;
  kind: 'spelling' | 'grammar';
  message: string;
  suggestions: string[];
  /** The words at fault, as written. */
  words: string;
}

/** Where the checker is: said in the editor while it gets ready, or if it can't. */
export const useCheckerStatus = create<{ status: 'idle' | 'loading' | 'ready' | 'failed' }>(() => ({
  status: 'idle',
}));

/** Harper's kinds of problem worth a line in handwritten-style notes; the rest is style advice. */
const SPELLING = new Set(['Spelling', 'Typo']);
const GRAMMAR = new Set([
  'Agreement',
  'Grammar',
  'Malapropism',
  'Eggcorn',
  'BoundaryError',
  'WordOrder',
  'Usage',
  'WordChoice',
  'Repetition',
]);

let loaded: { dialect: SpellingSetting; linter: Promise<Linter> } | null = null;

async function makeLinter(dialect: SpellingSetting): Promise<Linter> {
  const harper = await import('harper.js');
  const { binary } = await import('harper.js/binary');
  // Fetched here, through the app's offline cache, and handed to the worker as a copy of
  // its own: a worker's own fetch may not reach that cache.
  const res = await fetch(binary.url);
  if (!res.ok) throw new Error(`The checker could not be fetched (${res.status})`);
  const url = URL.createObjectURL(new Blob([await res.arrayBuffer()], { type: 'application/wasm' }));
  const linter = new harper.WorkerLinter({
    binary: harper.createBinaryModuleFromUrl(url, 'full'),
    dialect: dialect === 'uk' ? harper.Dialect.British : harper.Dialect.American,
  });
  await linter.setup();
  return linter;
}

/** The checker for a dialect, loaded once. */
export function linterFor(dialect: SpellingSetting): Promise<Linter> {
  if (loaded?.dialect === dialect) return loaded.linter;
  if (loaded) void loaded.linter.then((l) => l.dispose()).catch(() => undefined);
  useCheckerStatus.setState({ status: 'loading' });
  const linter = makeLinter(dialect);
  loaded = { dialect, linter };
  linter.then(
    () => useCheckerStatus.setState({ status: 'ready' }),
    (err) => {
      console.error('The spelling checker could not start', err);
      loaded = null;
      useCheckerStatus.setState({ status: 'failed' });
    },
  );
  return linter;
}

/**
 * Where each character starts in JavaScript's counting. Harper counts characters as
 * Unicode code points, so an emoji is one to it and two here.
 */
export function codeUnitStarts(text: string): number[] {
  const out: number[] = [];
  let i = 0;
  for (const ch of text) {
    out.push(i);
    i += ch.length;
  }
  out.push(i);
  return out;
}

/** What a problem Harper reports becomes: the kind of line, its message and fixes. */
interface RawLint {
  kind: string;
  start: number;
  end: number;
  message: string;
  problem: string;
  suggestions: { kind: number; text: string }[];
}

/** Harper's problems in the app's terms, leaving out style advice. */
export function toFound(text: string, lints: readonly RawLint[]): Found[] {
  const at = codeUnitStarts(text);
  const out: Found[] = [];
  for (const l of lints) {
    const kind = SPELLING.has(l.kind) ? 'spelling' : GRAMMAR.has(l.kind) ? 'grammar' : null;
    if (!kind) continue;
    const start = at[l.start];
    const end = at[l.end];
    if (start === undefined || end === undefined || end <= start) continue;
    const suggestions = l.suggestions
      // Replace, remove, or add after the words.
      .map((s) => (s.kind === 1 ? '' : s.kind === 2 ? l.problem + s.text : s.text))
      .filter((s, i, all) => s !== l.problem && all.indexOf(s) === i)
      .slice(0, 5);
    out.push({ start, end, kind, message: l.message, suggestions, words: l.problem });
  }
  return out;
}

/** Check one piece of text. */
export async function checkText(linter: Linter, text: string): Promise<Found[]> {
  const lints = await linter.lint(text, { language: 'plaintext' });
  const raw = lints.map((l): RawLint => ({
    kind: l.lint_kind(),
    start: l.span().start,
    end: l.span().end,
    message: l.message(),
    problem: l.get_problem_text(),
    suggestions: l.suggestions().map((s) => ({ kind: s.kind(), text: s.get_replacement_text() })),
  }));
  return toFound(text, raw);
}
