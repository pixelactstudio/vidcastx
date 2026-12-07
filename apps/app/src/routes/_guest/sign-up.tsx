import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { SignUpForm } from "#app/features/auth";

export const Route = createFileRoute("/_guest/sign-up")({
  validateSearch: z.object({ redirect: z.string().optional() }),
  head: () => ({ meta: [{ title: "Sign up · VidcastX" }] }),
  component: SignUpRoute,
});

function SignUpRoute() {
  const { redirect } = Route.useSearch();
  return <SignUpForm redirectTo={redirect} />;
}
