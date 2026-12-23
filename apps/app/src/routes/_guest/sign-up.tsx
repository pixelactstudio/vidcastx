import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { env } from "#app/env";
import { SignUpForm } from "#app/features/auth";
import { getAuthConfig } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/sign-up")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  loader: () => getAuthConfig(),
  head: () => ({ meta: [{ title: `Sign up · ${env.VITE_PRODUCT_NAME}` }] }),
  component: SignUpRoute,
});

function SignUpRoute() {
  const { redirect } = Route.useSearch();
  const { providers, captcha, signUp, password, signUpDomains } = Route.useLoaderData();
  return (
    <SignUpForm
      redirectTo={redirect}
      socialProviders={providers}
      captcha={captcha}
      signUpMode={signUp}
      passwordEnabled={password}
      allowedDomains={signUpDomains}
    />
  );
}
