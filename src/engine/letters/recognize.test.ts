import { describe, expect, it } from 'vitest';
import { buildRequest, parseCandidates, parseResponse, readWord, resolveReading } from './recognize';

const strokes = [
  [100, 200, 0.5, 110, 210, 0.5],
  [120, 205, 0.5, 130, 220, 0.5],
];

describe('reading a handwritten word', () => {
  it('sends only the word, moved to the origin and in screen units, with its context', () => {
    const body = buildRequest(strokes, { lang: 'de', context: 'Das ist', zoom: 2 });
    const r = body.requests[0];
    expect(r.language).toBe('de');
    expect(r.pre_context).toBe('Das ist');
    expect(r.ink).toEqual([
      [[0, 20], [0, 20], []],
      [[40, 60], [10, 40], []],
    ]);
    expect(r.writing_guide).toEqual({ writing_area_width: 60, writing_area_height: 40 });
  });

  it('takes the best reading as one word', () => {
    expect(parseResponse(['SUCCESS', [['id', ['Größe', 'Grosse'], [], {}]]])).toBe('Größe');
    expect(parseResponse(['SUCCESS', [['id', ['', 'ok'], [], {}]]])).toBe('ok');
    // Words written close together come back as one reading; their spaces stay.
    expect(parseResponse(['SUCCESS', [['id', [' Ich  heiße Dhruv'], [], {}]]])).toBe('Ich heiße Dhruv');
  });

  it('gives nothing for errors and empty answers', () => {
    expect(parseResponse(['FAILED_TO_PARSE_REQUEST_BODY'])).toBeNull();
    expect(parseResponse(['SUCCESS', [['id', [], [], {}]]])).toBeNull();
    expect(parseResponse(null)).toBeNull();
    expect(parseResponse({})).toBeNull();
  });

  it('leaves the writing alone when no reader can be reached', async () => {
    const down = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    const opts = { langs: ['en', 'de'] as const, prefer: 'en' as const, myWords: [], context: '', zoom: 1 };
    expect(await readWord(strokes, { ...opts, langs: [...opts.langs], fetcher: down })).toBeNull();
    const ok = (async () =>
      new Response(
        JSON.stringify(['SUCCESS', [['id', [' hello', 'hello', 'hallo'], [], {}]]]),
      )) as unknown as typeof fetch;
    expect(await readWord(strokes, { ...opts, langs: ['en'], fetcher: ok })).toEqual({ text: 'hello', lang: 'en' });
  });

  it('drops spaces and repeats from the readings', () => {
    expect(parseCandidates(['SUCCESS', [['id', [' Dhruv', 'Dhruv', ' thruv'], [], {}]]])).toEqual(['Dhruv', 'thruv']);
  });
});

describe('reading English and German together', () => {
  const both = (en: string[], de: string[]) => [
    { lang: 'en' as const, candidates: en },
    { lang: 'de' as const, candidates: de },
  ];

  it('keeps a name that neither language knows, from My words', () => {
    const lists = both(['Drew', 'Dhruv', 'Draw'], ['Druv', 'Dhrun', 'Dhruv']);
    expect(resolveReading(lists, { prefer: 'de', myWords: ['Dhruv'] })?.text).toBe('Dhruv');
    // Same in an English sentence, and with punctuation after it.
    const end = both(['Drew.', 'Dhruv.'], ['Dhruv.']);
    expect(resolveReading(end, { prefer: 'en', myWords: ['Dhruv'] })?.text).toBe('Dhruv.');
  });

  it('finds My words inside a reading of several words', () => {
    const lists = both(['Ich heiße Drew', 'Ich heiße Dhruw'], ['Ich heiße Dhrun']);
    expect(resolveReading(lists, { prefer: 'de', myWords: ['Dhruv'] })?.text).toBe('Ich heiße Dhruv');
  });

  it('turns a near miss of a word in My words into that word', () => {
    expect(resolveReading(both(['Dhruw'], ['Dhruw']), { prefer: 'en', myWords: ['Dhruv'] })?.text).toBe('Dhruv');
    // Short words are never guessed at: "an" is not "and".
    expect(resolveReading(both(['an'], ['an']), { prefer: 'en', myWords: ['and'] })?.text).toBe('an');
  });

  it('prefers what both languages agree on', () => {
    const lists = both(['Dhruv', 'Drew'], ['Druv', 'Dhruv']);
    expect(resolveReading(lists, { prefer: 'de', myWords: [] })?.text).toBe('Dhruv');
  });

  it('follows the language of the line on close calls', () => {
    const lists = both(['heibe', 'heiße'], ['heiße', 'heibe']);
    expect(resolveReading(lists, { prefer: 'de', myWords: [] })).toEqual({ text: 'heiße', lang: 'de' });
    const works = both(['works', 'Works'], ['werks', 'works']);
    expect(resolveReading(works, { prefer: 'en', myWords: [] })).toEqual({ text: 'works', lang: 'en' });
  });

  it('skips readings that cannot be drawn', () => {
    const lists = both(['€uro', 'Euro'], ['Euro']);
    expect(resolveReading(lists, { prefer: 'de', myWords: [], accept: (t) => !t.includes('€') })?.text).toBe('Euro');
  });
});
