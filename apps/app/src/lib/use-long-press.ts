import type { MouseEvent } from "react";
import { useEffect, useRef } from "react";

const HOLD_MS = 500;

/**
 * A press held on a link or button, which is how a phone selects. The click that ends it does nothing
 * else. Without `onHold` it is an ordinary press.
 */
export function useLongPress(onHold: (() => void) | undefined) {
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const cancel = () => {
    clearTimeout(timer.current);
  };
  useEffect(
    () => () => {
      clearTimeout(timer.current);
    },
    [],
  );
  return {
    onPointerDown: () => {
      held.current = false;
      if (!onHold) return;
      timer.current = setTimeout(() => {
        held.current = true;
        onHold();
      }, HOLD_MS);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    // Scrolling takes the pointer away.
    onPointerCancel: cancel,
    onClick: (event: MouseEvent) => {
      if (held.current) event.preventDefault();
    },
    // The hold would also open the browser's own menu for the link.
    onContextMenu: (event: MouseEvent) => {
      if (onHold) event.preventDefault();
    },
  };
}
