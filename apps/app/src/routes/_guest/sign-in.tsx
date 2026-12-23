import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { SignInForm } from "#app/features/auth";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: `Sign in · ${env.VITE_PRODUCT_NAME}` }] }),
  component: SignInRoute,
});

function SignInRoute() {
  const { redirect } = Route.useSearch();
  const { providers, captcha, password } = Route.useLoaderData();
  return <SignInForm redirectTo={redirect} socialProviders={providers} captcha={captcha} passwordEnabled={password} />;
}
