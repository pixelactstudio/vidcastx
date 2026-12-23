import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";

import type { SocialProviderId } from "#app/features/settings/validator/settings-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ListRow } from "#app/components/list-row";
import { ProviderIcon } from "#app/features/auth";
import { useLinkSocial, useUnlinkAccount } from "#app/features/settings/api/account-mutations";
import { PROVIDER_LABELS } from "#app/features/settings/constants/providers";
import { formatDate } from "#app/lib/format";

interface LinkedAccount {
  id: string;
  providerId: string;
  createdAt: Date | string;
}

interface ProviderRowsProps {
  userId: string;
  /** The social providers this server has credentials for. */
  providers: readonly SocialProviderId[];
  accounts: readonly LinkedAccount[];
}

/** One row for each provider: connect it, or disconnect it while another way in is left. */
export function ProviderRows({ userId, providers, accounts }: ProviderRowsProps) {
  const link = useLinkSocial();
  const unlink = useUnlinkAccount(userId);
  const [leaving, setLeaving] = useState<{ id: string; provider: string } | null>(null);
  const hasPassword = accounts.some((account) => account.providerId === "credential");

  return (
    <>
      {providers.map((provider) => {
        const account = accounts.find((entry) => entry.providerId === provider);
        const label = PROVIDER_LABELS[provider];
        return (
          <ListRow
            key={provider}
            lead={
              <span
                aria-hidden
                className="bg-secondary flex size-8 shrink-0 items-center justify-center rounded-md *:size-4"
              >
                <ProviderIcon provider={provider} />
              </span>
            }
            title={label}
            description={account ? `Connected ${formatDate(account.createdAt)}` : "Not connected"}
            end={
              account ? (
                accounts.length > 1 ? (
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={unlink.isPending}
                    aria-label={`Disconnect ${label}`}
                    onClick={() => {
                      setLeaving({ id: account.id, provider: label });
                    }}
                  >
                    Disconnect
                  </Button>
                ) : (
                  <span className="text-muted-foreground text-sm">Your only way in</span>
                )
              ) : (
                <Button
                  variant="outline"
                  size="xs"
                  disabled={link.isPending}
                  aria-label={`Connect ${label}`}
                  onClick={() => {
                    link.mutate(provider);
                  }}
                >
                  Connect
                </Button>
              )
            }
          />
        );
      })}
      <ConfirmDialog
        destructive
        open={leaving !== null}
        onOpenChange={(open) => {
          if (!open) setLeaving(null);
        }}
        title={`Disconnect ${leaving?.provider ?? ""}?`}
        description={`You then sign in with ${hasPassword ? "your email and password" : "your other accounts"}. You can connect it again.`}
        confirmLabel="Disconnect"
        pending={unlink.isPending}
        onConfirm={() => {
          if (!leaving) return;
          unlink.mutate(leaving, {
            onSettled: () => {
              setLeaving(null);
            },
          });
        }}
      />
    </>
  );
}
