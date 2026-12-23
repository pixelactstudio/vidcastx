import { useEffect } from "react";
import { Lock01 } from "@untitledui/icons";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Switch } from "@vidcastx/ui/components/switch";

import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import type { SimulcastTargetFormValues } from "#app/features/live-streams/validator/simulcast-schema";
import { DialogCancel } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { InvalidMark } from "#app/components/invalid-mark";
import { emptySimulcastForm, simulcastFormFromTarget } from "#app/features/live-streams/utils/simulcast-form";
import { SimulcastTargetFormSchema } from "#app/features/live-streams/validator/simulcast-schema";

/** What the key's field says: the API masks all but the last characters, and none of a short key. */
function keyHelp(target: SimulcastTarget | null): string {
  if (!target) return "Stored encrypted and never shown again.";
  const ending = target.streamKeyHint.replaceAll("•", "");
  return `Stored encrypted${ending ? `, ends in ${ending}` : ""}. Leave empty to keep it.`;
}

interface SimulcastTargetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The target being edited; `null` adds a new one. */
  target: SimulcastTarget | null;
  /** Resolves when the target was saved; the dialog closes. Rejections keep it open. */
  onSubmit: (values: SimulcastTargetFormValues) => Promise<unknown>;
}

export function SimulcastTargetDialog({ open, onOpenChange, target, onSubmit }: SimulcastTargetDialogProps) {
  const form = useAppForm({
    defaultValues: target ? simulcastFormFromTarget(target) : emptySimulcastForm(),
    validators: { onSubmit: SimulcastTargetFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(value);
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so it can be fixed.
        console.error("simulcast target dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset(target ? simulcastFormFromTarget(target) : emptySimulcastForm());
  }, [open, target, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{target ? `Edit “${target.name}”` : "Add a simulcast target"}</DialogTitle>
          <DialogDescription>
            While the stream is live, it is forwarded as it is to this server. Copy the address and the key from the
            platform&apos;s live dashboard.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="name">
            {(field) => <field.TextField label="Name" placeholder="YouTube" autoFocus />}
          </form.AppField>
          <form.AppField name="url">
            {(field) => (
              <field.TextField
                label="Server address"
                placeholder="rtmp://a.rtmp.youtube.com/live2"
                description="The server only. The key goes below."
              />
            )}
          </form.AppField>
          <form.Field name="streamKey">
            {(field) => {
              const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
              return (
                <Field data-invalid={invalid}>
                  <FieldLabel htmlFor={field.name}>Stream key</FieldLabel>
                  <InputGroup>
                    <InputGroupAddon>
                      <Lock01 />
                    </InputGroupAddon>
                    <InputGroupInput
                      id={field.name}
                      name={field.name}
                      type="password"
                      autoComplete="off"
                      aria-invalid={invalid}
                      aria-describedby={`${field.name}-help`}
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(event) => {
                        field.handleChange(event.target.value);
                      }}
                    />
                    {invalid ? (
                      <InputGroupAddon align="inline-end">
                        <InvalidMark />
                      </InputGroupAddon>
                    ) : null}
                  </InputGroup>
                  {invalid ? (
                    <FieldError id={`${field.name}-help`} errors={field.state.meta.errors} />
                  ) : (
                    <FieldDescription id={`${field.name}-help`}>{keyHelp(target)}</FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>
          <form.Field name="enabled">
            {(field) => (
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={field.name}>Forward while live</FieldLabel>
                </FieldContent>
                <Switch
                  id={field.name}
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
              </Field>
            )}
          </form.Field>
          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving...">{target ? "Save changes" : "Add target"}</form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
