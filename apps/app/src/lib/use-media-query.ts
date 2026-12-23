import { useCallback, useSyncExternalStore } from "react";

/** Whether the media query matches now. False on the server. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = globalThis.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => {
        media.removeEventListener("change", onChange);
      };
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => globalThis.matchMedia(query).matches,
    () => false,
  );
}

/** Under Tailwind's `md`: a phone, where a page is laid out differently and not only narrower. */
export function useIsPhone(): boolean {
  return useMediaQuery("(max-width: 767px)");
}
