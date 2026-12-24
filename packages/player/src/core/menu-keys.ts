/** Where the viewer is in the player's menu when they press a key. */
export interface MenuFocus {
  /** On a setting's own page, not on the settings' or chapters' list. */
  page: boolean;
  /** The focused row opens a page. */
  submenu: boolean;
  /** The focused button's place among the buttons shown; -1 for none. */
  focused: number;
  /** How many buttons are shown. */
  count: number;
}

/**
 * What a key does in the menu: `leave` goes back from a page or closes the menu, `open` opens the
 * focused row's page, a number is the button to focus. Null for a key the menu has no use for.
 */
export function menuKeyAction(
  key: string,
  { page, submenu, focused, count }: MenuFocus,
): "leave" | "open" | number | null {
  const last = count - 1;
  switch (key) {
    case "Escape": {
      return "leave";
    }
    case "ArrowLeft": {
      return page ? "leave" : null;
    }
    case "ArrowRight": {
      return submenu ? "open" : null;
    }
    case "ArrowDown": {
      return focused >= last ? 0 : focused + 1;
    }
    case "ArrowUp": {
      return focused <= 0 ? last : focused - 1;
    }
    case "Home": {
      return 0;
    }
    case "End": {
      return last;
    }
    default: {
      return null;
    }
  }
}
