/**
 * Problems set aside with Ignore, kept on this device: a word for spelling, or the words
 * and message for grammar, so the same advice on other words still shows.
 */

const KEY = 'glassnote.spelling.ignored';

export const ignoreKey = (f: { kind: 'spelling' | 'grammar'; words: string; message: string }) =>
  f.kind === 'spelling' ? `s:${f.words.toLocaleLowerCase()}` : `g:${f.words.toLocaleLowerCase()}|${f.message}`;

export function loadIgnored(): Set<string> {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string') : []);
  } catch {
    return new Set();
  }
}

export function addIgnored(key: string): Set<string> {
  const set = loadIgnored();
  set.add(key);
  try {
    localStorage.setItem(KEY, JSON.stringify([...set].slice(-2000)));
  } catch {
    // Storage blocked: ignored until the app is closed.
  }
  return set;
}
