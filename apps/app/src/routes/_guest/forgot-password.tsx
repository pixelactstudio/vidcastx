import { createFileRoute } from "@tanstack/react-router";

import { ForgotPasswordForm } from "#app/features/auth";

export const Route = createFileRoute("/_guest/forgot-password")({
  head: () => ({ meta: [{ title: "Forgot password · Vidcastx" }] }),
  component: ForgotPasswordForm,
});
