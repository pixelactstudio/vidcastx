import { useQuery } from "@tanstack/react-query";
import { Mail01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { ErrorState } from "#app/components/error-state";
import { useLinkSocial, useUnlinkAccount } from "#app/features/settings/api/account-mutations";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { SettingsSection } from "#app/features/settings/components/settings-section";
import { formatDate } from "#app/lib/format";

const PROVIDER_LABELS: Record<SocialProviderId, string> = { google: "Google", github: "GitHub", discord: "Discord" };

function Initial({ label }: { label: string }) {
  return (
    <span
      aria-hidden
      className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg text-sm font-semibold"
    >
      {label.slice(0, 1)}
    </span>
  );
}

interface ConnectedAccountsSectionProps {
  userId: string;
  /** The social providers this server has credentials for. */
  providers: readonly SocialProviderId[];
}

/** How the user signs in: the password, and the social accounts that can be connected or disconnected. */
export function ConnectedAccountsSection({ userId, providers }: ConnectedAccountsSectionProps) {
  const accounts = useQuery(accountsQueryOptions(userId));
  const link = useLinkSocial();
  const unlink = useUnlinkAccount(userId);
  const linked = accounts.data ?? [];
  // The last way in cannot be removed.
  const canUnlink = linked.length > 1;
  const hasPassword = linked.some((account) => account.providerId === "credential");

  return (
    <SettingsSection
      title="Sign-in methods"
      description="Connect Google, GitHub or Discord to sign in with them as well as with your email."
    >
      {accounts.isPending ? <Skeleton className="h-24 w-full" /> : null}
      {accounts.isError ? (
        <ErrorState
          title="Could not load the sign-in methods"
          error={accounts.error}
          onRetry={() => {
            void accounts.refetch();
          }}
        />
      ) : null}
      {accounts.data ? (
        <ul aria-label="Sign-in methods" className="flex flex-col divide-y rounded-lg border">
          <li className="flex items-center gap-3 px-3 py-2.5">
            <span aria-hidden className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-lg">
              <Mail01 className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Email and password</p>
              <p className="text-muted-foreground text-xs">
                {hasPassword ? "Set" : "No password: you sign in with a connected account"}
              </p>
            </div>
            {hasPassword ? <Badge variant="success">Connected</Badge> : null}
          </li>
          {providers.map((provider) => {
            const account = linked.find((entry) => entry.providerId === provider);
            const label = PROVIDER_LABELS[provider];
            return (
              <li key={provider} className="flex items-center gap-3 px-3 py-2.5">
                <Initial label={label} />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-muted-foreground text-xs">
                    {account ? `Connected ${formatDate(account.createdAt)}` : "Not connected"}
                  </p>
                </div>
                {account ? <Badge variant="success">Connected</Badge> : null}
                {account ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!canUnlink || unlink.isPending}
                    title={canUnlink ? undefined : "Your only way to sign in cannot be removed"}
                    onClick={() => {
                      unlink.mutate(account.id);
                    }}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={link.isPending}
                    onClick={() => {
                      link.mutate(provider);
                    }}
                  >
                    Connect {label}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </SettingsSection>
  );
}
