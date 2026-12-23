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
  /** What to do with the secret, now that it will not be shown again. */
  warningTitle: string;
  warning?: ReactNode;
  /** The secret itself, in copy fields or a code block. */
  children: ReactNode;
  onClose: () => void;
  /** 720 wide, for a key in a code block. */
  wide?: boolean;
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
  children,
  onClose,
  wide = false,
}: SecretDialogProps) {
  return (
    <AlertDialog open={open}>
      <AlertDialogContent size="default" showCloseButton={false} className={wide ? "md:w-180" : undefined}>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex min-w-0 flex-col gap-4">
          {children}
          <Notice kind="warning" title={warningTitle}>
            {warning}
          </Notice>
        </div>
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>I have saved it</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
