// Relative imports only: `scripts/og-images.ts` loads this module with Node after the build.
import { createElement as h } from "react";
import { ImageResponse } from "takumi-js/response";

export interface SocialCard {
  title: string;
  description: string;
  /** The page's path, printed under the site's address. */
  path: string;
}

/** The light theme of the site (`styles/app.css`); the renderer reads no CSS variables. */
const ORANGE = "#ff4d00";
const TEXT = "#171717";
const MUTED = "#525252";
const LINK = "#b13100";
/** The squircle of the Vidcastx mark, on a 40×40 grid; a ring and a dot sit on it. */
const MARK_TILE =
  "M20 0C27.4768 0 31.2154 0 34 1.60742C35.8242 2.66064 37.3394 4.17577 38.3926 6C40.0002 8.7846 40 12.5232 40 20C40 27.4768 40.0002 31.2154 38.3926 34C37.3394 35.8242 35.8242 37.3394 34 38.3926C31.2154 40.0002 27.4768 40 20 40C12.5232 40 8.7846 40.0002 6 38.3926C4.17577 37.3394 2.66064 35.8242 1.60742 34C0 31.2154 0 27.4768 0 20C0 12.5232 0 8.7846 1.60742 6C2.66064 4.17577 4.17577 2.66064 6 1.60742C8.7846 0 12.5232 0 20 0Z";

/** A large part of the mark, running out of the top right corner. */
function mark() {
  return h(
    "svg",
    { width: 400, height: 400, viewBox: "0 0 40 40", style: { position: "absolute", left: 880, top: -150 } },
    h("path", { d: MARK_TILE, fill: ORANGE }),
    h("circle", { cx: 22, cy: 20, r: 16, fill: "#ffffff" }),
    h("circle", { cx: 26, cy: 20, r: 10, fill: ORANGE }),
  );
}

function name() {
  return h(
    "div",
    { style: { display: "flex", gap: 12, fontSize: 30 } },
    h("div", { style: { fontWeight: 600 } }, "Vidcastx"),
    h("div", { style: { color: MUTED } }, "Docs"),
  );
}

/** The 1200×630 image social networks show for a page. */
export function renderSocialCard({ title, description, path }: SocialCard): ImageResponse {
  const node = h(
    "div",
    {
      style: {
        display: "flex",
        flexDirection: "column",
        position: "relative",
        width: "100%",
        height: "100%",
        padding: "72px 80px",
        backgroundColor: "#ffffff",
        color: TEXT,
      },
    },
    mark(),
    name(),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: 20, marginTop: "auto" } },
      h(
        "div",
        { style: { fontSize: title.length > 24 ? 60 : 72, fontWeight: 600, lineHeight: 1.25, letterSpacing: -1.5 } },
        title,
      ),
      description.length > 0
        ? h("div", { style: { fontSize: 30, lineHeight: 1.27, color: MUTED, lineClamp: 3 } }, description)
        : null,
      h(
        "div",
        { style: { marginTop: 20, fontSize: 24, fontWeight: 500, color: LINK } },
        `vidcastx.damnlabs.com${path}`,
      ),
    ),
  );
  return new ImageResponse(node, { width: 1200, height: 630, format: "png" });
}
