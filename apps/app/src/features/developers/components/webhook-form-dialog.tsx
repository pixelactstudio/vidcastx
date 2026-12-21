import { useEffect } from "react";

import { Webhook } from "lucide-react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Switch } from "@vidcastx/ui/components/switch";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { WEBHOOK_EVENTS } from "#app/features/developers/constants/webhook-events";
import {
  emptyWebhookForm,
  toggleEvent,
  toWebhookBody,
  webhookFormFromEndpoint,
} from "#app/features/developers/utils/webhook-form";
import { WebhookFormSchema } from "#app/features/developers/validator/developers-schema";

interface WebhookFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The endpoint being edited; `null` creates a new one. */
  endpoint: WebhookEndpoint | null;
  /** Resolves when the endpoint was saved; the dialog closes. Rejections keep it open. */
  onSubmit: (body: WebhookBody) => Promise<unknown>;
}

export function WebhookFormDialog({ open, onOpenChange, endpoint, onSubmit }: WebhookFormDialogProps) {
  const initial = endpoint ? webhookFormFromEndpoint(endpoint) : emptyWebhookForm();
  const form = useAppForm({
    defaultValues: initial,
    validators: { onSubmit: WebhookFormSchema },
    onSubmit: async ({ value }) => {
      try {
        await onSubmit(toWebhookBody(value));
        onOpenChange(false);
      } catch (error) {
        // The mutation already logged the failure and showed a toast; stay open so the URL can be fixed.
        console.error("webhook dialog submit failed", error);
      }
    },
  });

  useEffect(() => {
    if (open) form.reset(endpoint ? webhookFormFromEndpoint(endpoint) : emptyWebhookForm());
  }, [open, endpoint, form]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogIconHeader icon={Webhook}>
          <DialogTitle>{endpoint ? "Edit webhook" : "Add a webhook"}</DialogTitle>
          <DialogDescription>Vidcastx sends a signed JSON POST to this URL when something happens.</DialogDescription>
        </DialogIconHeader>
        <form
          className="flex flex-col gap-4"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <form.AppField name="url">
            {(field) => <field.TextField label="Endpoint URL" placeholder="https://example.com/webhooks" autoFocus />}
          </form.AppField>
          <form.AppField name="description">
            {(field) => <field.TextField label="Description (optional)" placeholder="Production" />}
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
                <FieldLabel htmlFor={field.name}>Enabled</FieldLabel>
              </Field>
            )}
          </form.Field>

          <form.Field name="filterEvents">
            {(field) => (
              <Field orientation="horizontal">
                <Switch
                  id={field.name}
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
                <FieldLabel htmlFor={field.name}>Only send selected events</FieldLabel>
              </Field>
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.filterEvents}>
            {(filterEvents) =>
              filterEvents ? (
                <form.Field name="events">
                  {(field) => (
                    <fieldset className="flex flex-col gap-2">
                      <legend className="sr-only">Events</legend>
                      {WEBHOOK_EVENTS.map((event) => (
                        <Field key={event.type} orientation="horizontal">
                          <Checkbox
                            id={`event-${event.type}`}
                            checked={field.state.value.includes(event.type)}
                            onCheckedChange={(checked) => {
                              field.handleChange(toggleEvent(field.state.value, event.type, checked));
                            }}
                          />
                          <div className="flex flex-col gap-0.5">
                            <FieldLabel htmlFor={`event-${event.type}`} className="font-mono">
                              {event.type}
                            </FieldLabel>
                            <FieldDescription>{event.description}</FieldDescription>
                          </div>
                        </Field>
                      ))}
                      {field.state.meta.errors.length > 0 ? <FieldError errors={field.state.meta.errors} /> : null}
                    </fieldset>
                  )}
                </form.Field>
              ) : (
                <p className="text-muted-foreground text-sm">Every event is sent, including ones added later.</p>
              )
            }
          </form.Subscribe>

          <DialogFooter>
            <DialogCancel />
            <form.AppForm>
              <form.SubmitButton pendingLabel="Saving...">
                {endpoint ? "Save changes" : "Add webhook"}
              </form.SubmitButton>
            </form.AppForm>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
