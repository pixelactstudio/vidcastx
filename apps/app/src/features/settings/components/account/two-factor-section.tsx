import { useState } from "react";

import { Button } from "@vidcastx/ui/components/button";

import { SettingRow } from "#app/components/setting-row";
import { SettingsSection } from "#app/components/settings-section";
import { NewBackupCodesDialog } from "#app/features/settings/components/account/new-backup-codes-dialog";
import { TurnOffTwoFactorDialog } from "#app/features/settings/components/account/turn-off-two-factor-dialog";
import { TwoFactorSetupDialog } from "#app/features/settings/components/account/two-factor-setup-dialog";

interface TwoFactorSectionProps {
  enabled: boolean;
  /** Whether the account has a password to confirm changes with; provider-only accounts have none. */
  hasPassword: boolean;
}

/** Two-factor sign-in with an authenticator app and backup codes (DATA-09). */
export function TwoFactorSection({ enabled, hasPassword }: TwoFactorSectionProps) {
  const [dialog, setDialog] = useState<"setup" | "codes" | "off" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  return (
    <SettingsSection
      title="Two-factor authentication"
      description="After your password, sign-in asks for a code from an authenticator app."
    >
      <SettingRow
        title={enabled ? "On" : "Off"}
        description={
          enabled
            ? "Lost your phone? Sign in with a backup code."
            : "Some organizations require it before they open."
        }
        className="max-md:flex-col max-md:gap-3"
      >
        {enabled ? (
          <>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("codes");
              }}
            >
              New backup codes
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setDialog("off");
              }}
            >
              Turn off
            </Button>
          </>
        ) : (
          <Button
            variant="outline"
            onClick={() => {
              setDialog("setup");
            }}
          >
            Set up two-factor
          </Button>
        )}
      </SettingRow>
      {/* Stays open while turning on: `enabled` changes before the dialog closes. */}
      <TwoFactorSetupDialog open={dialog === "setup"} onOpenChange={close} hasPassword={hasPassword} />
      <NewBackupCodesDialog open={dialog === "codes"} onOpenChange={close} hasPassword={hasPassword} />
      <TurnOffTwoFactorDialog open={dialog === "off"} onOpenChange={close} hasPassword={hasPassword} />
    </SettingsSection>
  );
}
