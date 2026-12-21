import { useEffect, useSyncExternalStore } from "react";

/** One step of a page's own trail in the top bar, e.g. `Library › Customer stories`. */
export interface PageCrumb {
  label: string;
  /** The list it leads back to; the last crumb is the page itself and needs none. */
  to?: "/library" | "/playlists" | "/live/streams";
  /** With `/library`: the folder it opens. */
  folder?: string;
}

const NONE: readonly PageCrumb[] = [];
let current: readonly PageCrumb[] = NONE;
const listeners = new Set<() => void>();

function publish(next: readonly PageCrumb[]): void {
  current = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The trail the page on screen asked for, or none: the top bar then names the page from its address. */
export function useCurrentPageCrumbs(): readonly PageCrumb[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => NONE,
  );
}

/** Names the page in the top bar once its data is known (a folder, a video); `null` while it is not. */
export function usePageCrumbs(crumbs: readonly PageCrumb[] | null): void {
  const next = crumbs ?? NONE;
  useEffect(() => {
    // Every render builds a new array; only a different trail is published.
    if (JSON.stringify(next) !== JSON.stringify(current)) publish(next);
  });
  useEffect(
    () => () => {
      publish(NONE);
    },
    [],
  );
}
