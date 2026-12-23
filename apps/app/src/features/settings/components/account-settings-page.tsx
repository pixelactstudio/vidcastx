import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { useQuery } from "@tanstack/react-query";

import { PageHeader } from "#app/components/page-header";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { DeleteAccountSection } from "#app/features/settings/components/account/delete-account-section";
import { DevicesSection } from "#app/features/settings/components/account/devices-section";
import { NotificationsSection } from "#app/features/settings/components/account/notifications-section";
import { ProfileSection } from "#app/features/settings/components/account/profile-section";
import { SigningInSection } from "#app/features/settings/components/account/signing-in-section";
import { TwoFactorSection } from "#app/features/settings/components/account/two-factor-section";
import { YourDataSection } from "#app/features/settings/components/account/your-data-section";
import { SaveScope } from "#app/features/settings/components/shared/save-scope";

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

/** The signed-in person's own settings, in every organization. */
export function AccountSettingsPage({ user, currentSessionId, socialProviders }: AccountSettingsPageProps) {
  const accounts = useQuery(accountsQueryOptions(user.id));
  // Only an email and password account has a password to confirm changes with.
  const hasPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;
  return (
    <SaveScope message="Your name is changed">
      <PageHeader
        title="Account"
        description={
          <>
            Your own profile and sign-in<span className="max-md:hidden">, in every organization</span>.
          </>
        }
      />
      <div className="flex flex-col">
        <ProfileSection name={user.name} image={user.image ?? null} />
        <SigningInSection
          userId={user.id}
          email={user.email}
          emailVerified={user.emailVerified}
          providers={socialProviders}
        />
        <TwoFactorSection enabled={user.twoFactorEnabled} hasPassword={hasPassword} />
        <DevicesSection userId={user.id} currentSessionId={currentSessionId} />
        <NotificationsSection userId={user.id} email={user.email} />
        <YourDataSection userId={user.id} />
        <DeleteAccountSection userId={user.id} />
      </div>
    </SaveScope>
  );
}
