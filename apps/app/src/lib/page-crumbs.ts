import { useEffect, useSyncExternalStore } from "react";

/** One step of a detail page's trail, e.g. `Library › Customer stories`. */
export interface PageCrumb {
  label: string;
  /** For the phone's back title, when the label is too long for it. */
  shortLabel?: string;
  /** The list it leads back to. */
  to?: "/library" | "/playlists" | "/live/streams" | "/settings" | "/developers/webhooks";
  /** With `/library`: the folder it opens. */
  folder?: string;
  /** With `/live/streams`: the stream it opens. */
  liveStream?: string;
  /** With `/developers/webhooks`: the endpoint it opens. */
  webhook?: string;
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

/** The trail of the page on screen, or none: the phone's top bar turns it into its back arrow. */
export function useCurrentPageCrumbs(): readonly PageCrumb[] {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => NONE,
  );
}

/** Publishes a page's trail while it is on screen. */
export function usePageCrumbs(next: readonly PageCrumb[]): void {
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

export function hasTarget(crumb: PageCrumb): crumb is PageCrumb & { to: NonNullable<PageCrumb["to"]> } {
  return crumb.to !== undefined;
}

/** The last crumb that leads somewhere: where the phone's back arrow goes. */
export function backCrumb(crumbs: readonly PageCrumb[]) {
  return crumbs.findLast((crumb) => hasTarget(crumb));
}
