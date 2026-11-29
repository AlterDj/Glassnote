import { useEffect, useState } from 'react';
import type { Engine, TextProblem } from '@/engine/engine';
import { parseMyWords, useSettings } from '@/features/settings';
import { checkText, linterFor, useCheckerStatus, type Found } from '../checker';
import { addIgnored, ignoreKey, loadIgnored } from '../ignored';

/** How long typing rests before the text is checked again. */
const REST_MS = 700;
/** While a box is being typed in, its text is looked at this often. */
const TYPING_MS = 1200;

/**
 * Spelling and grammar for the note being edited: the typed text is checked when it
 * changes (each different text once, remembered), the problems go to the engine to be
 * underlined, and a tap on one opens its fixes.
 */
export function useSpelling(engine: Engine, say: (text: string, ms?: number) => void) {
  const dialect = useSettings((s) => s.spelling);
  const myWords = useSettings((s) => s.myWords);
  const [ignoredVersion, setIgnoredVersion] = useState(0);
  const [tapped, setTapped] = useState<{ problem: TextProblem; x: number; y: number } | null>(null);

  useEffect(() => {
    if (dialect === 'off') {
      engine.setProblems([]);
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const seen = new Map<string, Found[]>();
    const words = parseMyWords(myWords);
    const mine = new Set(words.map((w) => w.toLocaleLowerCase()));
    const ignored = loadIgnored();

    const run = async () => {
      try {
        const linter = await linterFor(dialect);
        await linter.clearWords();
        if (words.length) await linter.importWords(words);
        const spots = engine.typedTexts();
        for (const spot of spots) {
          if (!alive) return;
          if (!seen.has(spot.text)) seen.set(spot.text, await checkText(linter, spot.text));
        }
        if (!alive) return;
        const problems: TextProblem[] = [];
        for (const spot of engine.typedTexts()) {
          for (const f of seen.get(spot.text) ?? []) {
            if (ignored.has(ignoreKey(f))) continue;
            if (f.kind === 'spelling' && mine.has(f.words.toLocaleLowerCase())) continue;
            problems.push({
              ...spot,
              start: f.start,
              end: f.end,
              kind: f.kind,
              message: f.message,
              suggestions: f.suggestions,
            });
          }
        }
        engine.setProblems(problems);
      } catch {
        // The checker could not start (offline the first time): Settings says so.
      }
    };
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), REST_MS);
    };
    later();
    const offPersist = engine.onPersist((kind) => kind === 'doc' && later());
    // Typing doesn't save the note on every key; its text is looked at while it goes on.
    const watch = setInterval(() => engine.getState().typing && later(), TYPING_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearInterval(watch);
      offPersist();
    };
  }, [engine, dialect, myWords, ignoredVersion]);

  // The checker's first fetch is big: say what is happening, and if it can't be had.
  useEffect(
    () =>
      useCheckerStatus.subscribe((s, before) => {
        if (s.status === before.status) return;
        if (s.status === 'loading') say('Getting the spelling checker ready: about 20 MB, the first time only', 8000);
        else if (s.status === 'ready' && before.status === 'loading')
          say('Spelling and grammar are checked as you type', 2500);
        else if (s.status === 'failed')
          say("The spelling checker couldn't be fetched; it tries again when you're online", 5000);
      }),
    [say],
  );

  useEffect(
    () =>
      engine.onRequest((req) => {
        if (req === 'spelling') setTapped(engine.spellingTapped());
      }),
    [engine],
  );

  const close = () => setTapped(null);
  return {
    tapped,
    close,
    fix: (replacement: string) => {
      if (tapped) engine.fixProblem(tapped.problem, replacement);
      close();
    },
    ignore: () => {
      if (!tapped) return;
      const p = tapped.problem;
      addIgnored(ignoreKey({ kind: p.kind, words: p.text.slice(p.start, p.end), message: p.message }));
      setIgnoredVersion((v) => v + 1);
      close();
    },
    addWord: () => {
      if (!tapped) return;
      const p = tapped.problem;
      const word = p.text.slice(p.start, p.end).trim();
      const s = useSettings.getState();
      if (word) s.set({ myWords: s.myWords.trim() ? `${s.myWords.trim()}, ${word}` : word });
      close();
    },
  };
}
