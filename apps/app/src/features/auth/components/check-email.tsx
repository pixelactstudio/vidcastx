import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Mail01 } from "@untitledui/icons";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import { SignedOutPage, TEXT_LINK } from "#app/components/signed-out-page";
import { resendVerificationEmail } from "#app/features/auth/api/auth-actions";
import { failureToast } from "#app/lib/error-notice";

/** Shown after sign-up (and when sign-in is refused for an unverified email). */
export function CheckEmail({ email }: { email: string }) {
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    const result = await resendVerificationEmail(email);
    setSending(false);
    if (result.ok) toast.success("Verification email sent");
    else failureToast("Could not send the verification email", result.message);
  }

  return (
    <SignedOutPage
      icon={Mail01}
      title="Check your email"
      description={`We sent a verification link to ${email}. Open it to finish creating your account.`}
      foot={
        <Link to="/sign-in" className={TEXT_LINK}>
          Back to sign in
        </Link>
      }
    >
      <Button
        type="button"
        variant="outline"
        size="lg"
        disabled={sending}
        aria-busy={sending}
        className={cn(sending && "disabled:bg-accent disabled:opacity-100")}
        onClick={() => {
          void resend();
        }}
      >
        {sending ? <Spinner /> : null}
        {sending ? "Sending..." : "Resend the email"}
      </Button>
      <p className="text-muted-foreground text-center text-sm">
        Wrong address?{" "}
        <a href="/sign-up" className={TEXT_LINK}>
          Sign up again
        </a>
      </p>
    </SignedOutPage>
  );
}
