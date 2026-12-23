import { createFileRoute } from "@tanstack/react-router";

import { SigningKeysPage } from "#app/features/developers";
import { pageHead } from "#app/lib/page-title";

export const Route = createFileRoute("/_authenticated/_app/developers/signing-keys")({
  head: () => pageHead("Signing keys"),
  component: SigningKeysPage,
});
