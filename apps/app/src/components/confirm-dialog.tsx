import type { LucideIcon } from "lucide-react";
import { Trash2 } from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@vidcastx/ui/components/alert-dialog";

import { Spinner } from "#app/components/spinner";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  /** Style the confirm button as destructive. */
  destructive?: boolean;
  /** Defaults to a bin for destructive dialogs, and to no icon otherwise. */
  icon?: LucideIcon;
  pending?: boolean;
  onConfirm: () => void;
}

/** Asks before something that cannot be undone. The caller closes it when the work is done. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  icon: Icon = destructive ? Trash2 : undefined,
  pending = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          {Icon ? (
            <AlertDialogMedia
              className={
                destructive
                  ? "bg-utility-rose-50 text-destructive ring-utility-rose-50/60 mt-1 mr-1 ml-1 size-9 rounded-full border-0 shadow-none ring-6"
                  : "size-10 rounded-lg"
              }
            >
              <Icon className="size-5" />
            </AlertDialogMedia>
          ) : null}
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} disabled={pending} onClick={onConfirm}>
            {pending ? <Spinner /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
