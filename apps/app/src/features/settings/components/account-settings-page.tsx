import { useQuery } from "@tanstack/react-query";

import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { PageHeader } from "#app/components/page-header";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { AccountExportSection } from "#app/features/settings/components/account-export-section";
import { ConnectedAccountsSection } from "#app/features/settings/components/connected-accounts-section";
import { DeleteAccountSection } from "#app/features/settings/components/delete-account-section";
import { EmailSection } from "#app/features/settings/components/email-section";
import { NotificationsSection } from "#app/features/settings/components/notifications-section";
import { PasswordSection } from "#app/features/settings/components/password-section";
import { ProfileSection } from "#app/features/settings/components/profile-section";
import { SessionsSection } from "#app/features/settings/components/sessions-section";
import { TwoFactorSection } from "#app/features/settings/components/two-factor-section";

interface AccountSettingsPageProps {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    twoFactorEnabled: boolean;
    image?: string | null | undefined;
  };
  currentSessionId: string;
  socialProviders: readonly SocialProviderId[];
}

/**
 * The signed-in user's own settings: profile, password, two-factor sign-in, sign-in methods, sessions, and
 * deleting the account.
 */
export function AccountSettingsPage({ user, currentSessionId, socialProviders }: AccountSettingsPageProps) {
  const accounts = useQuery(accountsQueryOptions(user.id));
  // Only an email and password account has a password to change.
  const hasPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader
        title="Your account"
        description="Only you see these. They follow you across every organization you belong to."
      />
      <ProfileSection name={user.name} image={user.image ?? null} />
      <EmailSection email={user.email} emailVerified={user.emailVerified} />
      {hasPassword ? <PasswordSection userId={user.id} /> : null}
      <TwoFactorSection enabled={user.twoFactorEnabled} hasPassword={hasPassword} />
      <ConnectedAccountsSection userId={user.id} providers={socialProviders} />
      <SessionsSection userId={user.id} currentSessionId={currentSessionId} />
      <NotificationsSection userId={user.id} email={user.email} />
      <AccountExportSection userId={user.id} />
      <DeleteAccountSection userId={user.id} />
    </div>
  );
}
