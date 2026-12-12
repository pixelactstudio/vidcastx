import { createFileRoute } from "@tanstack/react-router";

import { env } from "#app/env";
import { handleOembed } from "#app/features/watch";

export const Route = createFileRoute("/oembed")({
  server: {
    handlers: {
      GET: ({ request }) => handleOembed(request, { appUrl: env.VITE_APP_URL, productName: env.VITE_PRODUCT_NAME }),
    },
  },
});
