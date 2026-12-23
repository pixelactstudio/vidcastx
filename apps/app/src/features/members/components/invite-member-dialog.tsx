import { useEffect, useState } from "react";
import { Send, UserPlus } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { FolderOption } from "#app/features/members/api/folder-access";
import type { OrgRole } from "#app/lib/permissions";
import { CopyButton } from "#app/components/copy-button";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { env } from "#app/env";
import { FolderChecklist } from "#app/features/members/components/folder-checklist";
import { invitationLink } from "#app/features/members/utils/invitation";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { InviteFormSchema, isLimitableRole } from "#app/features/members/validator/member-schema";

interface InviteMemberDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The roles the inviter may hand out. */
  roles: OrgRole[];
  /** The organization's folders, to limit a member or viewer to some. */
  folders: FolderOption[];
  organizationName: string;
  /** Resolves with the new invitation; the dialog then shows its link. Rejections keep the form open. */
  onInvite: (input: { email: string; role: OrgRole; folderIds?: string[] }) => Promise<{ id: string }>;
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

const NEW_INVITE = { email: "", role: "member" as OrgRole, limited: false, folderIds: [] as string[] };

export function InviteMemberDialog({
  open,
  onOpenChange,
  roles,
  folders,
  organizationName,
  onInvite,
  emailDelivery,
}: InviteMemberDialogProps) {
  const [created, setCreated] = useState<{ email: string; link: string } | null>(null);
  const form = useAppForm({
    defaultValues: NEW_INVITE,
    validators: { onSubmit: InviteFormSchema },
    onSubmit: async ({ value }) => {
      try {
        const email = value.email.trim();
        const limit = value.limited && isLimitableRole(value.role);
        const invitation = await onInvite({
          email,
          role: value.role,
          ...(limit ? { folderIds: value.folderIds } : {}),
        });
        setCreated({ email, link: invitationLink(env.VITE_APP_URL, invitation.id) });
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
        console.error("invite dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) {
      form.reset(NEW_INVITE);
      setCreated(null);
    }
  }, [open, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100vh-2rem)] overflow-y-auto">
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
              <DialogDescription>They join {organizationName} once they accept the invitation.</DialogDescription>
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
                        if (!chosen) return;
                        field.handleChange(chosen);
                        // Clears a folder error the new role hides, so it cannot block sending.
                        form.setFieldValue("folderIds", []);
                      }}
                    >
                      {roles.map((role) => (
                        <NativeSelectOption key={role} value={role}>
                          {ROLE_LABELS[role]}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <dl className="bg-secondary flex flex-col gap-1.5 rounded-lg border p-3 text-sm">
                      {roles.map((role) => (
                        <div key={role} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2">
                          <dt className={cn(role === field.state.value ? "font-semibold" : "text-muted-foreground")}>
                            {ROLE_LABELS[role]}
                          </dt>
                          <dd className="text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</dd>
                        </div>
                      ))}
                    </dl>
                  </Field>
                )}
              </form.Field>
              <form.Subscribe selector={(state) => [state.values.role, state.values.limited] as const}>
                {([role, limited]) =>
                  isLimitableRole(role) ? (
                    <>
                      <form.Field name="limited">
                        {(field) => (
                          <Field orientation="horizontal">
                            <Switch
                              id="invite-limited"
                              checked={field.state.value}
                              onCheckedChange={(checked) => {
                                field.handleChange(checked);
                                form.setFieldValue("folderIds", []);
                              }}
                            />
                            <FieldContent>
                              <FieldLabel htmlFor="invite-limited">Limit to chosen folders</FieldLabel>
                              <FieldDescription>Off: they see the whole library.</FieldDescription>
                            </FieldContent>
                          </Field>
                        )}
                      </form.Field>
                      {limited ? (
                        <form.Field name="folderIds">
                          {(field) => (
                            <Field data-invalid={!field.state.meta.isValid}>
                              <FolderChecklist
                                folders={folders}
                                value={field.state.value}
                                onChange={field.handleChange}
                              />
                              {field.state.meta.isValid ? null : <FieldError errors={field.state.meta.errors} />}
                            </Field>
                          )}
                        </form.Field>
                      ) : null}
                    </>
                  ) : null
                }
              </form.Subscribe>
              <DialogFooter>
                <DialogCancel />
                <form.AppForm>
                  <form.SubmitButton pendingLabel="Inviting...">
                    <Send />
                    Send invitation
                  </form.SubmitButton>
                </form.AppForm>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
