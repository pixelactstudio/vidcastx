import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock01, Mail01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { SettingsSection } from "#app/components/settings-section";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { ChangeEmailDialog } from "#app/features/settings/components/account/change-email-dialog";
import { ChangePasswordDialog } from "#app/features/settings/components/account/change-password-dialog";
import { ProviderRows } from "#app/features/settings/components/account/provider-rows";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { PROVIDER_LABELS } from "#app/features/settings/constants/providers";

interface SigningInSectionProps {
  userId: string;
  email: string;
  emailVerified: boolean;
  providers: readonly SocialProviderId[];
}

/** Every way into the account in one list: the address, the password and the connected accounts. */
export function SigningInSection({ userId, email, emailVerified, providers }: SigningInSectionProps) {
  const accounts = useQuery(accountsQueryOptions(userId));
  const [dialog, setDialog] = useState<"email" | "password" | null>(null);
  const linked = accounts.data ?? [];
  const hasPassword = linked.some((account) => account.providerId === "credential");
  const signsInWith = providers
    .filter((provider) => linked.some((account) => account.providerId === provider))
    .map((provider) => PROVIDER_LABELS[provider])
    .join(" and ");
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <SettingsSection title="Signing in" description="The ways into your account. The last one must stay.">
      {accounts.isPending ? <RowsSkeleton /> : null}
      {accounts.isLoadingError ? (
        <LoadError
          title="The ways to sign in could not be loaded"
          note="You stay signed in."
          error={accounts.error}
          onRetry={() => {
            void accounts.refetch();
          }}
        />
      ) : null}
      {accounts.data ? (
        <ul aria-label="Ways to sign in" className="flex flex-col">
          <ListRow
            wrap
            lead={<IconTile small icon={Mail01} />}
            title="Email address"
            badges={emailVerified ? null : <Badge variant="outline">Not confirmed</Badge>}
            description={email}
            end={
              <Button
                variant="outline"
                size="xs"
                onClick={() => {
                  setDialog("email");
                }}
              >
                Change email
              </Button>
            }
          />
          <ListRow
            wrap
            lead={<IconTile small icon={Lock01} />}
            title="Password"
            description={hasPassword ? "Set" : `None. You sign in with ${signsInWith || "a connected account"}.`}
            end={
              hasPassword ? (
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => {
                    setDialog("password");
                  }}
                >
                  Change password
                </Button>
              ) : null
            }
          />
          <ProviderRows userId={userId} providers={providers} accounts={linked} />
        </ul>
      ) : null}
      <ChangeEmailDialog open={dialog === "email"} onOpenChange={close} email={email} verified={emailVerified} />
      <ChangePasswordDialog open={dialog === "password"} onOpenChange={close} userId={userId} />
    </SettingsSection>
  );
}
