import { afterEach, describe, expect, it, vi } from 'vitest';
import { eachOf, TooSlow, within } from './timing';

afterEach(() => vi.useRealTimers());

describe('never waiting for ever', () => {
  it('an upload that never answers fails in time', async () => {
    vi.useFakeTimers();
    const never = within(1000, 'a part', new Promise(() => {}));
    const failed = expect(never).rejects.toBeInstanceOf(TooSlow);
    await vi.advanceTimersByTimeAsync(1001);
    await failed;
  });

  it('works through a list a few at a time, and stops at a failure', async () => {
    const done: number[] = [];
    await eachOf([0, 1, 2, 3, 4], 2, async (n) => void done.push(n));
    expect(done.sort()).toEqual([0, 1, 2, 3, 4]);
    const tried: number[] = [];
    await expect(
      eachOf([0, 1, 2, 3, 4, 5], 2, async (n) => {
        tried.push(n);
        await Promise.resolve();
        if (n === 1) throw new Error('no');
      }),
    ).rejects.toThrow('no');
    expect(tried.length).toBeLessThan(6);
  });
});
