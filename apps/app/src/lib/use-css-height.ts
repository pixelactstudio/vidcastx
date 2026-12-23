import { useCallback } from "react";

/**
 * A ref that publishes an element's height (plus `extra` pixels) as a CSS variable on the page while it is there.
 * What stands at the foot of the window stacks this way: the save bar, the upload tray above it, toasts above both.
 */
export function useCssHeight(variable: `--${string}`, extra = 0) {
  return useCallback(
    (element: HTMLElement | null) => {
      if (!element || typeof ResizeObserver === "undefined") return;
      const root = document.documentElement.style;
      const observer = new ResizeObserver(() => {
        root.setProperty(variable, `${String(element.offsetHeight + extra)}px`);
      });
      observer.observe(element);
      return () => {
        observer.disconnect();
        root.removeProperty(variable);
      };
    },
    [variable, extra],
  );
}
