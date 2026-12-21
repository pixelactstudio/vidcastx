import { useEffect } from "react";

import { KeyRound } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Switch } from "@vidcastx/ui/components/switch";

import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import type { ApiKeyInput } from "#app/features/developers/utils/api-key-access";
import type { ApiKeyForm } from "#app/features/developers/validator/developers-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import {
  ACCESS_LEVELS,
  API_KEY_RESOURCES,
  accessFromScopes,
  expiryFrom,
  isAccessLevel,
  isKeyLifetime,
  KEY_LIFETIMES,
  noAccess,
  scopesFromAccess,
} from "#app/features/developers/utils/api-key-access";
import { ApiKeyFormSchema } from "#app/features/developers/validator/developers-schema";

interface CreateApiKeyDialogProps {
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

export function CreateApiKeyDialog({ open, onOpenChange, onSubmit, editing }: CreateApiKeyDialogProps) {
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
      <DialogContent className="sm:max-w-md">
        <DialogIconHeader icon={KeyRound}>
          <DialogTitle>{isEditing ? "Edit the API key" : "Create an API key"}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? "The key keeps working wherever it is used, with the access you save."
              : "Name the key after what will use it, and give it only the access it needs."}
          </DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="CI pipeline" autoFocus />}
          </form.AppField>

          <form.Field name="fullAccess">
            {(field) => (
              <Field orientation="horizontal">
                <Switch
                  id="key-full-access"
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
                <div className="flex flex-col gap-0.5">
                  <FieldLabel htmlFor="key-full-access">Full access</FieldLabel>
                  <FieldDescription>Acts as an admin of the organization, except for managing keys.</FieldDescription>
                </div>
              </Field>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.fullAccess}>
            {(fullAccess) =>
              fullAccess ? null : (
                <form.Field name="access">
                  {(field) => (
                    <fieldset className="flex flex-col gap-2">
                      <legend className="mb-1 text-sm font-medium">Access</legend>
                      {API_KEY_RESOURCES.map((resource) => (
                        <div key={resource.id} className="flex items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-col">
                            <label htmlFor={`scope-${resource.id}`} className="text-sm">
                              {resource.label}
                            </label>
                            <span className="text-muted-foreground truncate text-sm">{resource.description}</span>
                          </div>
                          <NativeSelect
                            id={`scope-${resource.id}`}
                            className="w-36"
                            value={field.state.value[resource.id]}
                            onChange={(event) => {
                              const level = event.target.value;
                              if (isAccessLevel(level))
                                field.handleChange({ ...field.state.value, [resource.id]: level });
                            }}
                          >
                            {ACCESS_LEVELS.map((option) => (
                              <NativeSelectOption key={option.value} value={option.value}>
                                {option.label}
                              </NativeSelectOption>
                            ))}
                          </NativeSelect>
                        </div>
                      ))}
                      {field.state.meta.errors.length > 0 ? <FieldError errors={field.state.meta.errors} /> : null}
                    </fieldset>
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
                  <FieldDescription>An expired key stops working; create a new one to replace it.</FieldDescription>
                </Field>
              )}
            </form.Field>
          )}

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
