import { createFileRoute } from "@tanstack/react-router";

import { ApiKeysPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/api-keys")({
  head: () => pageHead("API keys"),
  component: ApiKeysPage,
});
