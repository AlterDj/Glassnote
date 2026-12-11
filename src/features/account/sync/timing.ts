/** A step that took too long to answer, as on a connection that went quiet. */
export class TooSlow extends Error {
  constructor(what: string) {
    super(`No answer in time: ${what}`);
    this.name = 'TooSlow';
  }
}

/** Wait for something, but no longer than this: syncing must never hang on one answer. */
export function within<T>(ms: number, what: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TooSlow(what)), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

/** Do something for each item, a few at a time, stopping at the first that fails. */
export async function eachOf<T>(items: readonly T[], atOnce: number, work: (item: T, i: number) => Promise<void>) {
  let next = 0;
  let failed = false;
  const worker = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        await work(items[i], i);
      } catch (err) {
        failed = true;
        throw err;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
}
