import { useEffect } from "react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { OrgRole } from "#app/lib/permissions";
import { useAppForm } from "#app/components/form/use-app-form";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { InviteFormSchema } from "#app/features/members/validator/member-schema";

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The roles the inviter may hand out. */
  roles: OrgRole[];
  /** Resolves when the invitation exists; the dialog closes. Rejections keep it open. */
  onInvite: (input: { email: string; role: OrgRole }) => Promise<unknown>;
}

export function InviteMemberDialog({ open, onOpenChange, roles, onInvite }: InviteMemberDialogProps) {
  const form = useAppForm({
    defaultValues: { email: "", role: "member" as OrgRole },
    validators: { onSubmit: InviteFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await onInvite({ email: value.email.trim(), role: value.role });
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
        console.error("invite dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset({ email: "", role: "member" });
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite a member</DialogTitle>
          <DialogDescription>They join this organization once they accept the invitation.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="email">
            {(field) => <field.TextField label="Email" type="email" placeholder="name@example.com" autoFocus />}
          </form.AppField>
          <form.Field name="role">
            {(field) => (
              <Field>
                <FieldLabel htmlFor={field.name}>Role</FieldLabel>
                <NativeSelect
                  id={field.name}
                  value={field.state.value}
                  onChange={(event) => {
                    const chosen = roles.find((role) => role === event.target.value);
                    if (chosen) field.handleChange(chosen);
                  }}
                >
                  {roles.map((role) => (
                    <NativeSelectOption key={role} value={role}>
                      {ROLE_LABELS[role]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </Field>
            )}
          </form.Field>
          <DialogFooter>
            <form.AppForm>
              <form.SubmitButton pendingLabel="Inviting...">Send invitation</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
