import { viewerThemeCss } from "#app/lib/viewer-theme";

/** The organization's colours on a page strangers see. */
export function ViewerTheme({ primary, player }: { primary?: string | null; player?: string | null }) {
  const css = viewerThemeCss(primary, player);
  return css === "" ? null : <style>{css}</style>;
}
