import type { ReactNode } from "react";
import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import { RootProvider } from "fumadocs-ui/provider/tanstack";

import { StaticSearchDialog } from "#docs/components/search";
import { absoluteUrl, SITE_DESCRIPTION, SITE_NAME } from "#docs/lib/shared";
import appCss from "#docs/styles/app.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: SITE_NAME },
      { name: "description", content: SITE_DESCRIPTION },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:type", content: "website" },
      { property: "og:title", content: SITE_NAME },
      { property: "og:description", content: SITE_DESCRIPTION },
      { property: "og:image", content: absoluteUrl("/og/docs/image.png") },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "theme-color", content: "#ff4d00" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", sizes: "48x48" },
      { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootDocument,
});

function RootDocument({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="flex min-h-screen flex-col">
        <RootProvider
          search={{ SearchDialog: StaticSearchDialog }}
          // The library's "Try in Playground" leaves no room for the path on a phone.
          i18n={{ translations: { "Try in Playground(playground)": "Test" } }}
        >
          {children}
        </RootProvider>
        <Scripts />
      </body>
    </html>
  );
}
