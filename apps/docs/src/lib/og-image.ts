// Relative imports only: `scripts/og-images.ts` loads this module with Node after the build.
import { createElement as h } from "react";
import { ImageResponse } from "takumi-js/response";

export interface SocialCard {
  title: string;
  description: string;
  /** The page's path, printed under the site's address. */
  path: string;
}

const TEAL = "#2dd4bf";
const MUTED = "rgba(226, 240, 238, 0.72)";

function brand() {
  return h(
    "div",
    { style: { display: "flex", alignItems: "center", gap: 18 } },
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          width: 56,
          height: 56,
          borderRadius: 14,
          backgroundColor: "#0f766e",
        },
      },
      h(
        "svg",
        { width: 26, height: 26, viewBox: "0 0 24 24" },
        h("path", { d: "M7 4.5v15l12.5-7.5z", fill: "#f0fdfa" }),
      ),
    ),
    h("div", { style: { fontSize: 34, fontWeight: 600, color: "#f0fdfa" } }, "VidcastX"),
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
        backgroundColor: "#081110",
        backgroundImage: "radial-gradient(circle at 85% 0%, rgba(45, 212, 191, 0.22), transparent 55%)",
        color: "#f0fdfa",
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
          borderTop: "2px solid rgba(45, 212, 191, 0.25)",
          fontSize: 26,
          color: TEAL,
        },
      },
      `vidcastx.damnlabs.com${path}`,
    ),
  );
  return new ImageResponse(node, { width: 1200, height: 630, format: "png" });
}
