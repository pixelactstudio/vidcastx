import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { Notice } from "#app/components/notice";
import { SettingsSection } from "#app/components/settings-section";
import { useDeleteAccount } from "#app/features/settings/api/account-mutations";
import { accountsQueryOptions } from "#app/features/settings/api/account-queries";
import { PasswordRow } from "#app/features/settings/components/account/password-row";
import { authErrorMessage, soleOwnerOf } from "#app/features/settings/utils/auth-errors";

const PHRASE = "delete my account";

export function DeleteAccountSection({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const accounts = useQuery(accountsQueryOptions(userId));
  const remove = useDeleteAccount();
  const needsPassword = accounts.data?.some((account) => account.providerId === "credential") ?? false;
  const soleOwner = remove.error ? soleOwnerOf(remove.error) : null;
  const rejected = remove.error && soleOwner === null ? authErrorMessage(remove.error) : null;

  return (
    <SettingsSection
      title="Delete account"
      description="Signs you out everywhere and erases your account after 30 days. Signing in again before then cancels it."
    >
      <Button
        variant="destructive-outline"
        className="self-start"
        onClick={() => {
          setOpen(true);
        }}
      >
        Delete account
      </Button>
      <p className="text-muted-foreground text-xs">
        If you are the only owner of an organization, make someone else an owner or delete it first.
      </p>
      <ConfirmDialog
        destructive
        open={open}
        onOpenChange={(next) => {
          if (!next) {
            setPassword("");
            remove.reset();
          }
          setOpen(next);
        }}
        title="Delete your account?"
        description={
          <>
            You are signed out everywhere at once. After 30 days{" "}
            <span className="max-md:hidden">
              your account, devices and ways to sign in are gone for good. Sign in before then to cancel.
            </span>
            <span className="md:hidden">all is gone for good, unless you sign in again.</span>
          </>
        }
        phrase={PHRASE}
        confirmLabel="Delete account"
        pending={remove.isPending}
        ready={!needsPassword || password !== ""}
        onConfirm={() => {
          remove.mutate(needsPassword ? password : undefined);
        }}
        notice={
          soleOwner ? (
            <Notice kind="error" title={`You are the only owner of ${soleOwner}`}>
              Make someone else an owner, or delete the organization first.
            </Notice>
          ) : null
        }
      >
        {needsPassword ? (
          <PasswordRow
            label="Your password"
            value={password}
            error={rejected}
            onChange={(value) => {
              remove.reset();
              setPassword(value);
            }}
          />
        ) : rejected ? (
          <p role="alert" className="text-destructive text-sm">
            {rejected}
          </p>
        ) : null}
      </ConfirmDialog>
    </SettingsSection>
  );
}
