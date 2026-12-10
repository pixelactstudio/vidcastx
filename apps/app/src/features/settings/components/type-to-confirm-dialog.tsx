import type { ReactNode } from "react";
import { useState } from "react";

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

import { Spinner } from "#app/components/spinner";

interface TypeToConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** What has to be typed to unlock the button. */
  phrase: string;
  confirmLabel: string;
  pending: boolean;
  onConfirm: () => void;
  /** More fields, such as a password. */
  children?: ReactNode;
  /** Whether those extra fields are complete. */
  ready?: boolean;
}

/** Asks for the name of what is about to go before an irreversible step. */
export function TypeToConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  phrase,
  confirmLabel,
  pending,
  onConfirm,
  children,
  ready = true,
}: TypeToConfirmDialogProps) {
  const [typed, setTyped] = useState("");
  const matches = typed.trim() === phrase;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setTyped("");
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (matches && ready) onConfirm();
          }}
        >
          {children}
          <Field>
            <FieldLabel htmlFor="confirm-phrase">
              Type <span className="font-mono font-semibold">{phrase}</span> to confirm
            </FieldLabel>
            <Input
              id="confirm-phrase"
              autoComplete="off"
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          </Field>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              Cancel
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || !ready || pending}>
              {pending ? <Spinner /> : null}
              {confirmLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
