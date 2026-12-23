import { useState } from "react";

import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";
import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { BackupCodes, DownloadBackupCodes } from "#app/components/backup-codes";
import { CopyButton } from "#app/components/copy-button";
import { useRegenerateBackupCodes } from "#app/features/settings/api/account-mutations";
import { PasswordPrompt } from "#app/features/settings/components/account/password-prompt";
import { authErrorMessage } from "#app/features/settings/utils/auth-errors";

/** The password first, then the codes: shown this once, and left only by saying they are kept. */
export function NewBackupCodesDialog({
  open,
  onOpenChange,
  hasPassword,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hasPassword: boolean;
}) {
  const regenerate = useRegenerateBackupCodes();
  const [codes, setCodes] = useState<string[] | null>(null);
  return (
    <>
      <Dialog
        open={open && codes === null}
        onOpenChange={(next) => {
          if (!next) regenerate.reset();
          onOpenChange(next);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Make new backup codes?</DialogTitle>
            <DialogDescription>The codes you have now stop working.</DialogDescription>
          </DialogHeader>
          <PasswordPrompt
            confirmLabel="Make new codes"
            hasPassword={hasPassword}
            pending={regenerate.isPending}
            error={regenerate.error ? authErrorMessage(regenerate.error) : null}
            onEdit={regenerate.reset}
            onConfirm={(password) => {
              regenerate.mutate(password, { onSuccess: setCodes });
            }}
          />
        </DialogContent>
      </Dialog>
      <AlertDialog open={codes !== null}>
        <AlertDialogContent size="sm" showCloseButton={false}>
          <AlertDialogHeader>
            <AlertDialogTitle>Your new backup codes</AlertDialogTitle>
            <AlertDialogDescription>
              The old codes no longer work. Keep these somewhere safe: each works once, and they are not shown again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <BackupCodes codes={codes ?? []} />
          <DownloadBackupCodes codes={codes ?? []} className="self-start" />
          <AlertDialogFooter>
            <CopyButton value={codes?.join("\n") ?? ""} label="Copy codes" />
            <Button
              onClick={() => {
                setCodes(null);
                regenerate.reset();
                onOpenChange(false);
              }}
            >
              I have saved them
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
