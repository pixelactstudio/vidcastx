import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { TwoFactorForm } from "#app/features/auth";

export const Route = createFileRoute("/_guest/two-factor")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({ meta: [{ title: `Two-factor authentication · ${env.VITE_PRODUCT_NAME}` }] }),
  component: TwoFactorRoute,
});

function TwoFactorRoute() {
  const { redirect } = Route.useSearch();
  return <TwoFactorForm redirectTo={redirect} />;
}
