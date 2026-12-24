import { Button } from "@vidcastx/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { OrganizationDomainValues } from "#app/features/settings/validator/settings-schema";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { MarkedInput } from "#app/components/invalid-mark";
import { useActiveOrg } from "#app/features/organizations";
import { useAddOrganizationDomain } from "#app/features/settings/api/organization-domains";
import { OrganizationDomainSchema } from "#app/features/settings/validator/settings-schema";
import { errorMessage } from "#app/lib/api-error";

const NEW_DOMAIN: OrganizationDomainValues = { domain: "", autoJoinRole: "member" };

function AddDomainForm({ onDone }: { onDone: () => void }) {
  const add = useAddOrganizationDomain();
  const form = useAppForm({
    defaultValues: NEW_DOMAIN,
    validators: { onSubmit: OrganizationDomainSchema },
    onSubmit: async ({ value }) => {
      try {
        await add.mutateAsync({ domain: value.domain.trim().toLowerCase(), autoJoinRole: value.autoJoinRole });
        onDone();
      } catch (error) {
        // The field shows the reason (a domain another organization holds, usually).
        console.error("domain add failed", error);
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
      <form.Field name="domain">
        {(field) => {
          const refused = add.isError ? errorMessage(add.error) : null;
          const invalid = refused !== null || (field.state.meta.isTouched && !field.state.meta.isValid);
          return (
            <Field data-invalid={invalid}>
              <FieldLabel htmlFor="new-domain">Domain</FieldLabel>
              <MarkedInput
                id="new-domain"
                placeholder="example.com"
                autoComplete="off"
                aria-invalid={invalid}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  add.reset();
                  field.handleChange(event.target.value);
                }}
              />
              {refused ? <FieldError>{refused}</FieldError> : null}
              {!refused && invalid ? <FieldError errors={field.state.meta.errors} /> : null}
              {invalid ? null : <FieldDescription>Without https:// or @</FieldDescription>}
            </Field>
          );
        }}
      </form.Field>
      <form.Field name="autoJoinRole">
        {(field) => (
          <Field>
            <FieldLabel htmlFor="new-domain-role">Joins as</FieldLabel>
            <NativeSelect
              id="new-domain-role"
              className="w-full"
              value={field.state.value}
              onChange={(event) => {
                field.handleChange(event.target.value === "viewer" ? "viewer" : "member");
              }}
            >
              <NativeSelectOption value="member">Member</NativeSelectOption>
              <NativeSelectOption value="viewer">Viewer</NativeSelectOption>
            </NativeSelect>
            <FieldDescription>Member or viewer. You can change each person&apos;s role later.</FieldDescription>
          </Field>
        )}
      </form.Field>
      <DialogFooter>
        <DialogCancel />
        <form.Subscribe selector={(state) => state.isSubmitting}>
          {(submitting) => (
            <Button type="submit" disabled={submitting}>
              {submitting ? <Spinner /> : null}
              Add domain
            </Button>
          )}
        </form.Subscribe>
      </DialogFooter>
    </form>
  );
}

export function AddDomainDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { name } = useActiveOrg();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add an email domain</DialogTitle>
          <DialogDescription>
            People who sign up with a verified address at it join {name} on their own.
          </DialogDescription>
        </DialogHeader>
        <AddDomainForm
          onDone={() => {
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
