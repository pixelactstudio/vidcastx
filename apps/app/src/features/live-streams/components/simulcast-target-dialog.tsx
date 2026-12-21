import { useEffect } from "react";

import { Share2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldLabel } from "@vidcastx/ui/components/field";
import { Switch } from "@vidcastx/ui/components/switch";

import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import type { SimulcastTargetFormValues } from "#app/features/live-streams/validator/simulcast-schema";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { emptySimulcastForm, simulcastFormFromTarget } from "#app/features/live-streams/utils/simulcast-form";
import { SimulcastTargetFormSchema } from "#app/features/live-streams/validator/simulcast-schema";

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
        <DialogIconHeader icon={Share2}>
          <DialogTitle>{target ? "Edit simulcast target" : "Add a simulcast target"}</DialogTitle>
          <DialogDescription>
            While the stream is live, it is forwarded as it is to this RTMP or RTMPS server. Copy the server and the
            stream key from the platform&apos;s live dashboard.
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
            {(field) => <field.TextField label="Name" placeholder="YouTube" autoFocus />}
          </form.AppField>
          <form.AppField name="url">
            {(field) => (
              <field.TextField
                label="Server URL"
                placeholder="rtmp://a.rtmp.youtube.com/live2"
                description="The server only; the key goes below."
              />
            )}
          </form.AppField>
          <form.AppField name="streamKey">
            {(field) => (
              <field.TextField
                label="Stream key"
                type="password"
                autoComplete="off"
                description={
                  target
                    ? `Stored encrypted (${target.streamKeyHint}). Leave empty to keep it.`
                    : "Stored encrypted and never shown again."
                }
              />
            )}
          </form.AppField>
          <form.Field name="enabled">
            {(field) => (
              <Field orientation="horizontal">
                <Switch
                  id={field.name}
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
                <FieldLabel htmlFor={field.name}>Forward while live</FieldLabel>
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
