import { createFileRoute } from "@tanstack/react-router";

import { ApiKeysPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/api-keys")({
  head: () => ({ meta: [{ title: "API keys · Vidcastx" }] }),
  component: ApiKeysPage,
});
