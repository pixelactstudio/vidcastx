// Relative imports only: `scripts/og-images.ts` loads this module with Node after the build.
import { createElement as h } from "react";
import { ImageResponse } from "takumi-js/response";

export interface SocialCard {
  title: string;
  description: string;
  /** The page's path, printed under the site's address. */
  path: string;
}

const ORANGE = "#ff4d00";
const ORANGE_LIGHT = "#ff9d6b";
const TEXT = "#fff7f2";
const MUTED = "rgba(255, 240, 230, 0.7)";
/** The squircle of the Vidcastx mark, on a 40×40 grid; a ring and a dot sit on it. */
const MARK_TILE =
  "M20 0C27.4768 0 31.2154 0 34 1.60742C35.8242 2.66064 37.3394 4.17577 38.3926 6C40.0002 8.7846 40 12.5232 40 20C40 27.4768 40.0002 31.2154 38.3926 34C37.3394 35.8242 35.8242 37.3394 34 38.3926C31.2154 40.0002 27.4768 40 20 40C12.5232 40 8.7846 40.0002 6 38.3926C4.17577 37.3394 2.66064 35.8242 1.60742 34C0 31.2154 0 27.4768 0 20C0 12.5232 0 8.7846 1.60742 6C2.66064 4.17577 4.17577 2.66064 6 1.60742C8.7846 0 12.5232 0 20 0Z";

function brand() {
  return h(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 18 } },
    h(
      "svg",
      { width: 56, height: 56, viewBox: "0 0 40 40" },
      h("path", { d: MARK_TILE, fill: ORANGE }),
      h("circle", { cx: 22, cy: 20, r: 16, fill: "#ffffff" }),
      h("circle", { cx: 26, cy: 20, r: 10, fill: ORANGE }),
    ),
    h("div", { style: { fontSize: 34, fontWeight: 600, color: TEXT } }, "Vidcastx"),
    h("div", { style: { fontSize: 34, color: MUTED } }, "Docs"),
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
        width: "100%",
        height: "100%",
        padding: "72px 80px",
        backgroundColor: "#0f0906",
        backgroundImage: "radial-gradient(circle at 85% 0%, rgba(255, 77, 0, 0.24), transparent 55%)",
        color: TEXT,
      },
    },
    brand(),
    h(
      "div",
      { style: { display: "flex", flexDirection: "column", gap: 24, marginTop: "auto" } },
      h(
        "div",
        { style: { fontSize: title.length > 40 ? 64 : 76, fontWeight: 700, lineHeight: 1.08, letterSpacing: -1.5 } },
        title,
      ),
      description.length > 0
        ? h("div", { style: { fontSize: 32, lineHeight: 1.4, color: MUTED, maxWidth: 980 } }, description)
        : null,
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          marginTop: 48,
          paddingTop: 28,
          borderTop: "2px solid rgba(255, 77, 0, 0.3)",
          fontSize: 26,
          color: ORANGE_LIGHT,
        },
      },
      `vidcastx.damnlabs.com${path}`,
    ),
  );
  return new ImageResponse(node, { width: 1200, height: 630, format: "png" });
}
