import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { SignInForm, SOCIAL_PROVIDERS } from "#app/features/auth";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/sign-in")({
  validateSearch: z.object({
    redirect: z.string().optional(),
    failed: z.enum(SOCIAL_PROVIDERS).optional().catch(undefined),
  }),
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: `Sign in · ${env.VITE_PRODUCT_NAME}` }] }),
  component: SignInRoute,
});

function SignInRoute() {
  const { redirect, failed } = Route.useSearch();
  const { providers, captcha, password } = Route.useLoaderData();
  return (
    <SignInForm
      redirectTo={redirect}
      failedProvider={failed}
      socialProviders={providers}
      captcha={captcha}
      passwordEnabled={password}
    />
  );
}
