import { useId } from "react";

import { DialogBody, DialogFooter } from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { FolderOption } from "#app/features/members/api/folder-access";
import type { CreatedInvitation } from "#app/features/members/components/invitation-created";
import type { OrgRole } from "#app/lib/permissions";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { SettingRow } from "#app/components/setting-row";
import { FolderChecklist } from "#app/features/members/components/folder-checklist";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { InviteFormSchema, isLimitableRole } from "#app/features/members/validator/member-schema";

export interface InviteInput {
  email: string;
  role: OrgRole;
  folderIds?: string[];
}

const NEW_INVITE = { email: "", role: "member" as OrgRole, limited: false, folderIds: [] as string[] };

interface InviteFormProps {
  /** The roles the inviter may hand out. */
  roles: OrgRole[];
  /** The organization's folders, to limit a member or viewer to some. */
  folders: FolderOption[];
  /** Resolves with the new invitation; rejections keep the form open. */
  onInvite: (input: InviteInput) => Promise<{ id: string; expiresAt: Date | string }>;
  onCreated: (invitation: CreatedInvitation) => void;
}

/** Who to invite, as what, and to which folders. */
export function InviteForm({ roles, folders, onInvite, onCreated }: InviteFormProps) {
  const id = useId();
  const form = useAppForm({
    defaultValues: NEW_INVITE,
    validators: { onSubmit: InviteFormSchema },
    onSubmit: async ({ value }) => {
      const email = value.email.trim();
      const limit = value.limited && isLimitableRole(value.role);
      try {
        const invitation = await onInvite({
          email,
          role: value.role,
          ...(limit ? { folderIds: value.folderIds } : {}),
        });
        onCreated({ id: invitation.id, email, expiresAt: invitation.expiresAt });
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
        console.error("invite failed", error);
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
      <DialogBody>
        <form.AppField name="email">
          {(field) => <field.TextField label="Email" type="email" placeholder="name@example.com" autoFocus />}
        </form.AppField>
        <form.Field name="role">
          {(field) => {
            const choose = (role: OrgRole) => {
              field.handleChange(role);
              // Clears a folder error the new role hides, so it cannot block sending.
              form.setFieldValue("folderIds", []);
            };
            return (
              <>
                <div className="max-md:hidden">
                  <RadioCards
                    id={`${id}-role`}
                    label="Role"
                    value={field.state.value}
                    options={roles.map((role) => ({
                      value: role,
                      label: ROLE_LABELS[role],
                      hint: ROLE_DESCRIPTIONS[role],
                    }))}
                    onChange={choose}
                  />
                </div>
                <Field className="md:hidden">
                  <FieldLabel htmlFor={`${id}-role-select`}>Role</FieldLabel>
                  <NativeSelect
                    id={`${id}-role-select`}
                    className="w-full"
                    value={field.state.value}
                    onChange={(event) => {
                      const chosen = roles.find((role) => role === event.target.value);
                      if (chosen) choose(chosen);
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
              </>
            );
          }}
        </form.Field>
        <form.Subscribe selector={(state) => [state.values.role, state.values.limited] as const}>
          {([role, limited]) =>
            isLimitableRole(role) ? (
              <>
                <form.Field name="limited">
                  {(field) => (
                    <SettingRow
                      title="Limit to chosen folders"
                      description="Off: they see the whole library."
                      htmlFor={`${id}-limited`}
                    >
                      <Switch
                        id={`${id}-limited`}
                        checked={field.state.value}
                        onCheckedChange={(checked) => {
                          field.handleChange(checked);
                          form.setFieldValue("folderIds", []);
                        }}
                      />
                    </SettingRow>
                  )}
                </form.Field>
                {limited ? (
                  <form.Field name="folderIds">
                    {(field) => (
                      <Field data-invalid={!field.state.meta.isValid}>
                        <FolderChecklist folders={folders} value={field.state.value} onChange={field.handleChange} />
                        {field.state.meta.isValid ? null : <FieldError errors={field.state.meta.errors} />}
                      </Field>
                    )}
                  </form.Field>
                ) : null}
              </>
            ) : null
          }
        </form.Subscribe>
      </DialogBody>
      <DialogFooter>
        <DialogCancel />
        <form.AppForm>
          <form.SubmitButton pendingLabel="Sending">Send invitation</form.SubmitButton>
        </form.AppForm>
      </DialogFooter>
    </form>
  );
}
