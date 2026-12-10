import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import { resendVerificationEmail } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";

/** Shown after sign-up (and when sign-in is refused for an unverified email). */
export function CheckEmail({ email }: { email: string }) {
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    const result = await resendVerificationEmail(email);
    setSending(false);
    if (result.ok) toast.success("Verification email sent");
    else toast.error(result.message);
  }

  return (
    <AuthLayout
      title="Check your email"
      description={`We sent a verification link to ${email}. Open it to finish creating your account.`}
      footer={
        <Link to="/sign-in" className="underline underline-offset-4">
          Back to sign in
        </Link>
      }
    >
      <Button
        type="button"
        variant="outline"
        disabled={sending}
        onClick={() => {
          void resend();
        }}
      >
        {sending ? "Sending..." : "Resend the email"}
      </Button>
    </AuthLayout>
  );
}
