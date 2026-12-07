import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SignInForm } from "#app/features/auth";

export const Route = createFileRoute("/_guest/sign-in")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({ meta: [{ title: "Sign in · VidcastX" }] }),
  component: SignInRoute,
});

function SignInRoute() {
  const { redirect } = Route.useSearch();
  return <SignInForm redirectTo={redirect} />;
}
