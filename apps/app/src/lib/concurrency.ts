/**
 * Runs tasks with at most `limit` of them at once; the others wait their turn in order. Each
 * `run` resolves or rejects as its task does.
 */
export function createLimiter(limit: number) {
  let active = 0;
  const waiting: (() => void)[] = [];

  function next(): void {
    active -= 1;
    waiting.shift()?.();
  }

  return {
    /** How many tasks are waiting for a slot. */
    get pending(): number {
      return waiting.length;
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      if (active >= limit) {
        await new Promise<void>((resolve) => {
          waiting.push(resolve);
        });
      }
      active += 1;
      try {
        return await task();
      } finally {
        next();
      }
    },
  };
}

/** `Promise.allSettled` over `items`, running at most `limit` calls of `fn` at once. Results keep the input order. */
export async function mapSettled<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<PromiseSettledResult<R>[]> {
  const limiter = createLimiter(limit);
  return Promise.allSettled(items.map((item) => limiter.run(() => fn(item))));
}
