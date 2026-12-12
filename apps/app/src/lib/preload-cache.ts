/** How long a guard's answer serves link-hover preloads. */
export const PRELOAD_REUSE_MS = 30_000;

type BeforeLoadCause = "enter" | "stay" | "preload";

interface Entry {
  at: number;
  value: Promise<unknown>;
}

/**
 * Remembers the last answer of each route guard call (session, organization context) so that
 * preloading a route on link hover reuses it for `PRELOAD_REUSE_MS` instead of asking the API
 * again. Real navigations (`enter`, `stay`, and `router.invalidate()` after a sign-in, sign-out or
 * organization switch) always ask afresh, and refresh what preloads reuse.
 */
export function createPreloadCache(now: () => number = Date.now) {
  const entries = new Map<string, Entry>();
  return {
    async get<T>(key: string, cause: BeforeLoadCause, load: () => Promise<T>): Promise<T> {
      const entry = entries.get(key);
      if (cause === "preload" && entry && now() - entry.at < PRELOAD_REUSE_MS) {
        // Only ever stored by `load` for the same key below.
        return entry.value as Promise<T>;
      }
      const value = load();
      entries.set(key, { at: now(), value });
      value.catch(() => {
        // A failed answer is not reused; the caller sees the failure itself.
        entries.delete(key);
      });
      return value;
    },
  };
}

/** The browser's cache; on the server every request starts empty (guards there never preload). */
export const preloadCache = createPreloadCache();
