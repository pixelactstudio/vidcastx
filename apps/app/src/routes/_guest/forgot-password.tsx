import { createFileRoute } from "@tanstack/react-router";

import { env } from "#app/env";
import { ForgotPasswordForm } from "#app/features/auth";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/forgot-password")({
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: `Forgot password · ${env.VITE_PRODUCT_NAME}` }] }),
  component: ForgotPasswordRoute,
});

function ForgotPasswordRoute() {
  const { captcha } = Route.useLoaderData();
  return <ForgotPasswordForm captcha={captcha} />;
}
