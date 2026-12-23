import { useEffect } from "react";

import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";

import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import type { ApiKeyInput } from "#app/features/developers/utils/api-key-access";
import type { ApiKeyForm } from "#app/features/developers/validator/developers-schema";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { AccessTable } from "#app/features/developers/components/key-access-fields";
import {
  accessFromScopes,
  expiryFrom,
  isKeyLifetime,
  KEY_LIFETIMES,
  noAccess,
  scopesFromAccess,
} from "#app/features/developers/utils/api-key-access";
import { ApiKeyFormSchema } from "#app/features/developers/validator/developers-schema";

const ACCESS_CHOICES = [
  { value: "full", label: "Full access", hint: "Acts as an admin, except for managing keys." },
  { value: "limited", label: "Limited access", hint: "Only what you choose for each resource." },
] as const;

interface ApiKeyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolves when the key exists (or is saved); the dialog closes. Rejections keep it open. */
  onSubmit: (input: ApiKeyInput) => Promise<unknown>;
  /** Editing instead of creating: the key as it is. Its expiry cannot change. */
  editing?: ApiKeyItem | null;
}

function initialValues(editing: ApiKeyItem | null | undefined): ApiKeyForm {
  if (!editing) return { name: "", fullAccess: true, access: noAccess(), lifetime: "never" };
  return { name: editing.name, ...accessFromScopes(editing.scopes), lifetime: "never" };
}

/** Names a key, says what it may do and, for a new one, how long it lives. */
export function ApiKeyDialog({ open, onOpenChange, onSubmit, editing }: ApiKeyDialogProps) {
  const isEditing = editing !== undefined && editing !== null;
  const form = useAppForm({
    defaultValues: initialValues(editing),
    validators: { onSubmit: ApiKeyFormSchema },
    onSubmit: async ({ value }) => {
      const scopes = scopesFromAccess(value.fullAccess, value.access);
      const expiresAt = isEditing ? undefined : expiryFrom(value.lifetime);
      try {
        await onSubmit({ name: value.name.trim(), scopes, ...(expiresAt ? { expiresAt } : {}) });
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be retried.
        console.error("API key dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset(initialValues(editing));
  }, [open, form, editing]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit the API key" : "Create an API key"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "The key keeps working, with the access you save."
              : "Name it after what will use it, with only the access it needs."}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <DialogBody>
            <form.AppField name="name">
              {(field) => <field.TextField label="Name" placeholder="CI pipeline" autoFocus />}
            </form.AppField>

            <form.Field name="fullAccess">
              {(field) => (
                <RadioCards
                  id="key-access"
                  label="Access"
                  className="sm:grid-cols-2"
                  value={field.state.value ? "full" : "limited"}
                  options={ACCESS_CHOICES}
                  onChange={(choice) => {
                    field.handleChange(choice === "full");
                  }}
                />
              )}
            </form.Field>

            <form.Subscribe selector={(state) => state.values.fullAccess}>
              {(fullAccess) =>
                fullAccess ? null : (
                  <form.Field name="access">
                    {(field) => (
                      <div className="flex flex-col gap-1.5">
                        <AccessTable
                          value={field.state.value}
                          onChange={(access) => {
                            field.handleChange(access);
                          }}
                        />
                        {field.state.meta.errors.length > 0 ? <FieldError errors={field.state.meta.errors} /> : null}
                      </div>
                    )}
                  </form.Field>
                )
              }
            </form.Subscribe>

            {isEditing ? null : (
              <form.Field name="lifetime">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="key-lifetime">Expires</FieldLabel>
                    <NativeSelect
                      id="key-lifetime"
                      className="w-full"
                      value={field.state.value}
                      onChange={(event) => {
                        const lifetime = event.target.value;
                        if (isKeyLifetime(lifetime)) field.handleChange(lifetime);
                      }}
                    >
                      {KEY_LIFETIMES.map((option) => (
                        <NativeSelectOption key={option.value} value={option.value}>
                          {option.label}
                        </NativeSelectOption>
                      ))}
                    </NativeSelect>
                    <FieldDescription>An expired key stops working. Create a new one to replace it.</FieldDescription>
                  </Field>
                )}
              </form.Field>
            )}
          </DialogBody>

          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              {isEditing ? (
                <form.SubmitButton pendingLabel="Saving...">Save changes</form.SubmitButton>
              ) : (
                <form.SubmitButton pendingLabel="Creating...">Create key</form.SubmitButton>
              )}
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
