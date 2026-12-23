import { textOn } from "@vidcastx/player/text-on";

const HEX_COLOR = /^#[\da-f]{6}$/i;

/** Only a `#rrggbb` colour gets into the page's CSS. */
function hexColor(value: string | null | undefined): string | null {
  return value && HEX_COLOR.test(value) ? value.toLowerCase() : null;
}

/**
 * The phone browser's bar on a viewer page: the accent, else dark. It replaces the app's orange one. A
 * `<meta>` takes a plain colour, not a variable.
 */
export function themeColorMeta(accentColor: string | null | undefined) {
  return { name: "theme-color", content: hexColor(accentColor) ?? "#0a0a0a" };
}

/**
 * The organization's colours as CSS for a viewer page: `primary` for the main button (black or white on
 * it, whichever reads better) and the watch page's buttons over the video, `player` for the played part.
 * Written on `:root`, so dialogs outside the page's element take them too. Empty without a colour: the
 * neutral look of `globals.css` stays.
 */
export function viewerThemeCss(primary: string | null | undefined, player: string | null | undefined): string {
  const accent = hexColor(primary);
  const progress = hexColor(player);
  const variables = [
    ...(accent ? [`--primary:${accent}`, `--primary-foreground:${textOn(accent) ?? "#ffffff"}`] : []),
    ...(progress ? [`--org-player:${progress}`] : []),
  ];
  if (variables.length === 0) return "";
  const page = `:root:has([data-viewer-page]),:root:has([data-embed-page]){${variables.join(";")}}`;
  return accent ? `${page}[data-viewer-page] vidcastx-player{--vidcastx-button-color:${accent}}` : page;
}
