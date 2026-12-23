import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { ResetPasswordForm } from "#app/features/auth";

/** Outside the guest layout: the emailed link must work whether or not this browser is signed in. */
export const Route = createFileRoute("/reset-password")({
  validateSearch: z.object({
    token: z.string().min(1).max(512).optional().catch(undefined),
    error: z.string().max(64).optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `Reset password · ${env.VITE_PRODUCT_NAME}` }] }),
  component: ResetPasswordRoute,
});

function ResetPasswordRoute() {
  const { token, error } = Route.useSearch();
  return <ResetPasswordForm token={token} error={error} />;
}
