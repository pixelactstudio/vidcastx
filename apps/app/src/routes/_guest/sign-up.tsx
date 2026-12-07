import { createFileRoute } from "@tanstack/react-router";

import { SignUpForm } from "#app/features/auth";

export const Route = createFileRoute("/_guest/sign-up")({
  head: () => ({ meta: [{ title: "Sign up · VidcastX" }] }),
  component: SignUpForm,
});
