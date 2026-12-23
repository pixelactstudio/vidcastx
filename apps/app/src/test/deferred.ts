/** A promise that a test settles itself, to look at the page while an answer is still on its way. */
export function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  const waiting: ((value: T) => void)[] = [];
  const promise = new Promise<T>((resolve) => {
    waiting.push(resolve);
  });
  return {
    promise,
    resolve: (value) => {
      for (const resolve of waiting) resolve(value);
    },
  };
}
