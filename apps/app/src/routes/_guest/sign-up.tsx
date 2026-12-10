import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SignUpForm } from "#app/features/auth";
import { getSocialProviders } from "#app/lib/auth.functions";

export const Route = createFileRoute("/_guest/sign-up")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  loader: () => getSocialProviders(),
  head: () => ({ meta: [{ title: "Sign up · Vidcastx" }] }),
  component: SignUpRoute,
});

function SignUpRoute() {
  const { redirect } = Route.useSearch();
  const socialProviders = Route.useLoaderData();
  return <SignUpForm redirectTo={redirect} socialProviders={socialProviders} />;
}
