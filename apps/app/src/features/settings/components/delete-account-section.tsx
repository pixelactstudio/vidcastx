import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { PasswordField } from "@vidcastx/ui/sdk/password-field";

import { useDeleteAccount } from "#app/features/settings/api/account-mutations";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { TypeToConfirmDialog } from "#app/features/settings/components/type-to-confirm-dialog";

const PHRASE = "delete my account";

export function DeleteAccountSection({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const accounts = useQuery(accountsQueryOptions(userId));
  const remove = useDeleteAccount();
  const needsPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;

  return (
    <>
      <SettingsSection
        danger
        title="Delete account"
        description="Signs you out everywhere and removes your account after 30 days."
        footer={
          <>
            <SectionHint>This cannot be undone once the 30 days are over.</SectionHint>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setOpen(true);
              }}
            >
              Delete account
            </Button>
          </>
        }
      />
      <TypeToConfirmDialog
        open={open}
        onOpenChange={(next) => {
          if (!next) setPassword("");
          setOpen(next);
        }}
        title="Delete your account?"
        description="You are signed out on every device right away, and the account is removed for good after 30 days."
        phrase={PHRASE}
        confirmLabel="Delete account"
        pending={remove.isPending}
        ready={!needsPassword || password !== ""}
        onConfirm={() => {
          remove.mutate(needsPassword ? password : undefined);
        }}
      >
        {needsPassword ? (
          <Field>
            <FieldLabel htmlFor="delete-password">Your password</FieldLabel>
            <PasswordField id="delete-password" value={password} onValueChange={setPassword} />
          </Field>
        ) : null}
      </TypeToConfirmDialog>
    </>
  );
}
