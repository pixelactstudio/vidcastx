import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { buttonVariants } from "@vidcastx/ui/components/button";

import { AuthLayout } from "#app/features/auth";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { TwoFactorSection } from "#app/features/settings/components/two-factor-section";

/**
 * Two-factor setup on its own, for someone whose organization requires it and who cannot open the app
 * until it is on (DATA-09).
 */
export function TwoFactorSetupScreen({ userId, enabled }: { userId: string; enabled: boolean }) {
  const accounts = useQuery(accountsQueryOptions(userId));
  const hasPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;
  return (
    <AuthLayout
      title="Set up two-factor authentication"
      description="Your organization asks for a code from an authenticator app at every sign-in."
      footer={
        <Link to="/home" className="underline underline-offset-4">
          Back to Vidcastx
        </Link>
      }
    >
      <TwoFactorSection enabled={enabled} hasPassword={hasPassword} />
      {enabled ? (
        <Link to="/home" className={buttonVariants()}>
          Continue
        </Link>
      ) : null}
    </AuthLayout>
  );
}
