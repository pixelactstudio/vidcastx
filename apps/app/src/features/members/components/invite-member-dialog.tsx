import { useEffect, useState } from "react";

import { UserPlus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { OrgRole } from "#app/lib/permissions";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { CopyButton } from "#app/components/copy-button";
import { useAppForm } from "#app/components/form/use-app-form";
import { env } from "#app/env";
import { invitationLink } from "#app/features/members/utils/invitation";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { InviteFormSchema } from "#app/features/members/validator/member-schema";

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The roles the inviter may hand out. */
  roles: OrgRole[];
  /** Resolves with the new invitation; the dialog then shows its link. Rejections keep the form open. */
  onInvite: (input: { email: string; role: OrgRole }) => Promise<{ id: string }>;
  /** `log`: the server has no SMTP, so the invitation email reaches nobody and the link must be sent by hand. */
  emailDelivery: "smtp" | "log";
}

/** The invitation's link to copy, with what happened to the email. */
function InvitationCreated({
  email,
  link,
  emailDelivery,
  onDone,
}: {
  email: string;
  link: string;
  emailDelivery: "smtp" | "log";
  onDone: () => void;
}) {
  return (
    <>
      <DialogIconHeader icon={UserPlus}>
        <DialogTitle>Invitation created</DialogTitle>
        <DialogDescription>
          {emailDelivery === "log"
            ? `This server has no email set up, so ${email} got no email. Send them this link yourself.`
            : `We emailed ${email} a link. You can also send them this one.`}
        </DialogDescription>
      </DialogIconHeader>
      <div className="flex items-center gap-2">
        <Input readOnly value={link} aria-label="Invitation link" className="font-mono text-sm" />
        <CopyButton value={link} label="Copy link" />
      </div>
      <p className="text-muted-foreground text-sm">
        It works once, for the person signed in with {email}, until it expires.
      </p>
      <DialogFooter>
        <Button type="button" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </>
  );
}

export function InviteMemberDialog({ open, onOpenChange, roles, onInvite, emailDelivery }: InviteMemberDialogProps) {
  const [created, setCreated] = useState<{ email: string; link: string } | null>(null);
  const form = useAppForm({
    defaultValues: { email: "", role: "member" as OrgRole },
    validators: { onSubmit: InviteFormSchema },
    onSubmit: async ({ value }) => {
      try {
        const email = value.email.trim();
        const invitation = await onInvite({ email, role: value.role });
        setCreated({ email, link: invitationLink(env.VITE_APP_URL, invitation.id) });
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
        console.error("invite dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) {
      form.reset({ email: "", role: "member" });
      setCreated(null);
    }
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {created ? (
          <InvitationCreated
            email={created.email}
            link={created.link}
            emailDelivery={emailDelivery}
            onDone={() => {
              onOpenChange(false);
            }}
          />
        ) : (
          <>
            <DialogIconHeader icon={UserPlus}>
              <DialogTitle>Invite a member</DialogTitle>
              <DialogDescription>They join this organization once they accept the invitation.</DialogDescription>
            </DialogIconHeader>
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
                    <FieldDescription>{ROLE_DESCRIPTIONS[field.state.value]}</FieldDescription>
                  </Field>
                )}
              </form.Field>
              <DialogFooter>
                <DialogCancel />
                <form.AppForm>
                  <form.SubmitButton pendingLabel="Inviting...">Send invitation</form.SubmitButton>
                </form.AppForm>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
