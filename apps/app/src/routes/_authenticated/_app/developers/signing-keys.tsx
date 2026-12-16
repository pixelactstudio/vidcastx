import { createFileRoute } from "@tanstack/react-router";

import { SigningKeysPage } from "#app/features/developers";

export const Route = createFileRoute("/_authenticated/_app/developers/signing-keys")({
  head: () => ({ meta: [{ title: "Signing keys · Vidcastx" }] }),
  component: SigningKeysPage,
});
