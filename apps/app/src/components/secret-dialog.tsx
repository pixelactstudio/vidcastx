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
  /** The warning stands above the secret instead of below it, where the secret is long. */
  warningFirst?: boolean;
  /** Further buttons, before the one that closes. */
  actions?: ReactNode;
  /** The button that closes it. */
  confirmLabel?: string;
  /** The secret itself, in copy fields or a code block. */
  children: ReactNode;
  onClose: () => void;
  /** A width other than a form's 520, such as `md:w-180` for a key in a code block. */
  className?: string;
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
  warningFirst = false,
  actions,
  confirmLabel = "I have saved it",
  children,
  onClose,
  className,
}: SecretDialogProps) {
  const notice = warningTitle ? (
    <Notice kind="warning" title={warningTitle}>
      {warning}
    </Notice>
  ) : null;
  return (
    <AlertDialog open={open}>
      <AlertDialogContent size="default" showCloseButton={false} className={className}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {warningFirst ? notice : null}
          {children}
          {warningFirst ? null : notice}
        </div>
        <AlertDialogFooter>
          {actions}
          <AlertDialogAction onClick={onClose}>{confirmLabel}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
