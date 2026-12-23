import type { ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";

import { Notice } from "#app/components/notice";

interface SecretDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  /** What to do with the secret, now that it will not be shown again; left out when the description says it. */
  warningTitle?: string;
  warning?: ReactNode;
  /** The button that closes it. */
  confirmLabel?: string;
  /** The secret itself, in copy fields or a code block. */
  children: ReactNode;
  onClose: () => void;
}

/**
 * Reveals a secret exactly once. It has no close button and ignores a click outside: the only way on is the
 * button, so a secret that cannot be shown again is never lost by accident.
 */
export function SecretDialog({
  open,
  title,
  description,
  warningTitle,
  warning,
  confirmLabel = "I have saved it",
  children,
  onClose,
}: SecretDialogProps) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent size="default" showCloseButton={false}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {children}
          {warningTitle ? (
            <Notice kind="warning" title={warningTitle}>
              {warning}
            </Notice>
          ) : null}
        </div>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
