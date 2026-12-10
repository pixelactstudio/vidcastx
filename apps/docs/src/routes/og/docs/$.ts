import { createFileRoute } from "@tanstack/react-router";

import { renderSocialCard } from "#docs/lib/og-image";
import { decodeImageUrl } from "#docs/lib/shared";
import { source } from "#docs/lib/source";

// A page's social image, drawn on request in development. The build writes them all to files instead
// (`scripts/og-images.ts`): the prerenderer keeps responses as text, which would break the PNG.
export const Route = createFileRoute("/og/docs/$")({
  server: {
    handlers: {
      GET: ({ params }) => {
        const page = source.getPage(decodeImageUrl(params._splat?.split("/") ?? []));
        if (!page) return new Response("Not found", { status: 404 });

        return renderSocialCard({
          title: page.data.title ?? "",
          description: page.data.description ?? "",
          path: page.url,
        });
      },
    },
  },
});
