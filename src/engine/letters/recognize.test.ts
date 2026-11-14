import { describe, expect, it } from 'vitest';
import { buildRequest, parseResponse, recognizeWord } from './recognize';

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
    expect(parseResponse(['SUCCESS', [['id', ['to day'], [], {}]]])).toBe('today');
  });

  it('gives nothing for errors and empty answers', () => {
    expect(parseResponse(['FAILED_TO_PARSE_REQUEST_BODY'])).toBeNull();
    expect(parseResponse(['SUCCESS', [['id', [], [], {}]]])).toBeNull();
    expect(parseResponse(null)).toBeNull();
    expect(parseResponse({})).toBeNull();
  });

  it('leaves the writing alone when the service cannot be reached', async () => {
    const down = (() => Promise.reject(new Error('offline'))) as unknown as typeof fetch;
    expect(await recognizeWord(strokes, { lang: 'en', context: '', zoom: 1, fetcher: down })).toBeNull();
    const ok = (async () =>
      new Response(JSON.stringify(['SUCCESS', [['id', ['hello'], [], {}]]]))) as unknown as typeof fetch;
    expect(await recognizeWord(strokes, { lang: 'en', context: '', zoom: 1, fetcher: ok })).toBe('hello');
  });
});
