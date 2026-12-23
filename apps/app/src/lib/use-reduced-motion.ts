import { useMediaQuery } from "#app/lib/use-media-query";

/** Whether the viewer asked the system for less motion. False on the server. */
export function useReducedMotion(): boolean {
  return useMediaQuery("(prefers-reduced-motion: reduce)");
}
