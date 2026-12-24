import { useSyncExternalStore } from "react";

const noSubscription = () => () => undefined;

/**
 * False on the server and during hydration, true afterwards. For values that must match the server's HTML
 * first (dates in UTC) and may then switch to something only the browser knows (the viewer's time zone).
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}
