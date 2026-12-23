/** From here the bar holds every button and menus are popups. */
const WIDE_FROM = 512;
/** Under this, only settings and full screen are left beside the transport. */
const SMALL_UNDER = 360;

/** How much room the player has for its controls. */
export type Layout = "wide" | "compact" | "small";

/** The layout for a player `width` pixels wide; 0 is a player that is not laid out yet. */
export function layoutFor(width: number): Layout {
  if (width >= WIDE_FROM || width === 0) return "wide";
  return width < SMALL_UNDER ? "small" : "compact";
}
