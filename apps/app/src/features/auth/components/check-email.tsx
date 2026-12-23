import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Mail01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";

import { resendVerificationEmail } from "#app/features/auth/api/auth-actions";
import { AuthLayout } from "#app/features/auth/components/auth-layout";
import { AUTH_LINK } from "#app/features/auth/utils/auth-link";

/** Shown after sign-up (and when sign-in is refused for an unverified email). */
export function CheckEmail({ email }: { email: string }) {
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    const result = await resendVerificationEmail(email);
    setSending(false);
    if (result.ok) toast.success("Verification email sent");
    else toast.error(result.message, { duration: Infinity });
  }

  return (
    <AuthLayout
      icon={Mail01}
      title="Check your email"
      description={`We sent a verification link to ${email}. Open it to finish creating your account.`}
      footer={
        <span className="flex flex-col gap-3">
          <span>
            Wrong address?{" "}
            <a href="/sign-up" className={AUTH_LINK}>
              Sign up again
            </a>
          </span>
          <Link to="/sign-in" className={AUTH_LINK}>
            Back to sign in
          </Link>
        </span>
      }
    >
      <Button
        type="button"
        variant="outline"
        size="lg"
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
