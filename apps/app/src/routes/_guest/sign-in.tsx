import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SignInForm } from "#app/features/auth";
import { getSocialProviders } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  loader: () => getSocialProviders(),
  head: () => ({ meta: [{ title: "Sign in · Vidcastx" }] }),
  component: SignInRoute,
});

function SignInRoute() {
  const { redirect } = Route.useSearch();
  const socialProviders = Route.useLoaderData();
  return <SignInForm redirectTo={redirect} socialProviders={socialProviders} />;
}
