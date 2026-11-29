// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { codeUnitStarts, toFound } from './checker';
import { addIgnored, ignoreKey, loadIgnored } from './ignored';

const lint = (kind: string, start: number, end: number, problem: string, suggestions: [number, string][] = []) => ({
  kind,
  start,
  end,
  message: `${kind} here`,
  problem,
  suggestions: suggestions.map(([k, text]) => ({ kind: k, text })),
});

describe("Harper's problems in the app's terms", () => {
  it('counts an emoji as two, as JavaScript does', () => {
    expect(codeUnitStarts('a😀b')).toEqual([0, 1, 3, 4]);
    // Harper says "teh" is characters 2–5 after the emoji; here that is 3–6.
    const [f] = toFound('😀 teh', [lint('Spelling', 2, 5, 'teh', [[0, 'the']])]);
    expect(f).toMatchObject({ start: 3, end: 6, kind: 'spelling', suggestions: ['the'], words: 'teh' });
  });

  it('keeps spelling and grammar, leaves out style advice', () => {
    const found = toFound('a b c', [
      lint('Typo', 0, 1, 'a'),
      lint('Agreement', 2, 3, 'b'),
      lint('Style', 4, 5, 'c'),
      lint('Readability', 0, 5, 'a b c'),
    ]);
    expect(found.map((f) => f.kind)).toEqual(['spelling', 'grammar']);
  });

  it('a removal offers nothing in its place; an addition comes after the words', () => {
    const [f] = toFound('the the cat', [
      lint('Repetition', 0, 4, 'the ', [
        [1, ''],
        [2, 'x'],
      ]),
    ]);
    expect(f.suggestions).toEqual(['', 'the x']);
  });
});

describe('ignoring', () => {
  beforeEach(() => localStorage.clear());

  it('a word for spelling, words and message for grammar, kept on this device', () => {
    const spelling = ignoreKey({ kind: 'spelling', words: 'Glassnote', message: 'x' });
    const grammar = ignoreKey({ kind: 'grammar', words: 'an cat', message: 'Use a' });
    addIgnored(spelling);
    addIgnored(grammar);
    expect(loadIgnored()).toEqual(new Set(['s:glassnote', 'g:an cat|Use a']));
  });
});
