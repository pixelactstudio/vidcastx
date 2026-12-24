import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";

import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { useChangeEmail } from "#app/features/settings/api/account-mutations";
import { ChangeEmailSchema } from "#app/features/settings/validator/settings-schema";

function EmailForm({ verified, onDone }: { verified: boolean; onDone: () => void }) {
  const change = useChangeEmail(verified);
  const form = useAppForm({
    defaultValues: { newEmail: "" },
    validators: { onSubmit: ChangeEmailSchema },
    onSubmit: async ({ value }) => {
      try {
        await change.mutateAsync(value.newEmail.trim().toLowerCase());
        onDone();
      } catch (error) {
        // The mutation already logged it and showed a toast; the address stays for a retry.
        console.error("email change failed", error);
      }
    },
  });
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.AppField name="newEmail">
        {(field) => <field.TextField label="New email address" type="email" autoComplete="email" />}
      </form.AppField>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel={verified ? "Sending..." : "Changing..."}>
            {verified ? "Send the link" : "Change email"}
          </form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}

/** Moves the account to another address, confirmed from that address when the current one is. */
export function ChangeEmailDialog({
  open,
  onOpenChange,
  email,
  verified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  email: string;
  verified: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Change your email address</DialogTitle>
          <DialogDescription>
            {verified
              ? "We send a link to the new address. Nothing changes until you open it."
              : `${email} is not confirmed yet, so the new address takes its place at once.`}
          </DialogDescription>
        </DialogHeader>
        <EmailForm
          verified={verified}
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
