import type { ReactNode } from "react";
import { useId, useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { Spinner } from "@vidcastx/ui/components/spinner";

import { DialogCancel } from "#app/components/dialog-parts";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  /** Style the confirm button as destructive. */
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  /** What has to be typed to unlock the button: the name of what is about to go. */
  phrase?: string;
  /** More fields, such as a password; under the phrase. */
  children?: ReactNode;
  /** What stands in the way, above the fields. */
  notice?: ReactNode;
  /** Whether those extra fields are complete. */
  ready?: boolean;
}

/** A question with a form of its own: the name typed out, or more fields, before an irreversible step. */
function TypedConfirm({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  destructive,
  pending,
  onConfirm,
  phrase,
  children,
  notice,
  ready = true,
}: ConfirmDialogProps) {
  const [typed, setTyped] = useState("");
  const id = useId();
  const unlocked = ready && (phrase === undefined || typed.trim() === phrase);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped("");
        onOpenChange(next);
      }}
    >
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (unlocked && !pending) onConfirm();
          }}
        >
          {notice}
          {phrase === undefined ? null : (
            <Field>
              <FieldLabel htmlFor={id}>Type {phrase} to confirm</FieldLabel>
              <Input
                id={id}
                autoComplete="off"
                placeholder={phrase}
                value={typed}
                onChange={(event) => {
                  setTyped(event.target.value);
                }}
              />
            </Field>
          )}
          {children}
          <DialogFooter>
            <DialogCancel>{cancelLabel}</DialogCancel>
            <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={!unlocked || pending}>
              {pending ? <Spinner /> : null}
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Asks before something that cannot be undone. The caller closes it when the work is done. */
export function ConfirmDialog(props: ConfirmDialogProps) {
  if (props.phrase !== undefined || props.children !== undefined) return <TypedConfirm {...props} />;
  const { open, onOpenChange, title, description, confirmLabel, destructive, pending, onConfirm, notice } = props;
  const { cancelLabel = "Cancel" } = props;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {notice}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction variant={destructive ? "destructive" : "default"} disabled={pending} onClick={onConfirm}>
            {pending ? <Spinner /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
