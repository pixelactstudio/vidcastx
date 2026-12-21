import { useEffect } from "react";
import { Webhook } from "lucide-react";

import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Field, FieldError, FieldLabel } from "@vidcastx/ui/components/field";
import { Switch } from "@vidcastx/ui/components/switch";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { WebhookBody } from "#app/features/developers/utils/webhook-form";
import { DialogCancel, DialogIconHeader } from "#app/components/dialog-parts";
import { useAppForm } from "#app/components/form/use-app-form";
import { RadioCards } from "#app/components/radio-cards";
import { WEBHOOK_EVENTS } from "#app/features/developers/constants/webhook-events";
import {
  emptyWebhookForm,
  toggleEvent,
  toWebhookBody,
  webhookFormFromEndpoint,
} from "#app/features/developers/utils/webhook-form";
import { WebhookFormSchema } from "#app/features/developers/validator/developers-schema";

const EVENT_CHOICES = [
  { value: "all", label: "All events", hint: "Every event is sent, including ones added later." },
  { value: "selected", label: "Only send selected events" },
] as const;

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
      <DialogContent className="max-h-[90vh] overflow-y-auto">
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

          <form.Field name="filterEvents">
            {(field) => (
              <RadioCards
                id="webhook-events"
                label="Events"
                value={field.state.value ? "selected" : "all"}
                options={EVENT_CHOICES}
                onChange={(choice) => {
                  field.handleChange(choice === "selected");
                }}
              />
            )}
          </form.Field>

          <form.Subscribe selector={(state) => state.values.filterEvents}>
            {(filterEvents) =>
              filterEvents ? (
                <form.Field name="events">
                  {(field) => (
                    <fieldset className="flex flex-col gap-2">
                      <legend className="sr-only">Selected events</legend>
                      <div className="grid max-h-56 gap-2 overflow-y-auto rounded-lg border p-3 sm:grid-cols-2">
                        {WEBHOOK_EVENTS.map((event) => (
                          <Field key={event.type} orientation="horizontal" title={event.description}>
                            <Checkbox
                              id={`event-${event.type}`}
                              checked={field.state.value.includes(event.type)}
                              onCheckedChange={(checked) => {
                                field.handleChange(toggleEvent(field.state.value, event.type, checked));
                              }}
                            />
                            <FieldLabel htmlFor={`event-${event.type}`} className="min-w-0 font-mono break-all">
                              {event.type}
                            </FieldLabel>
                          </Field>
                        ))}
                      </div>
                      {field.state.meta.errors.length > 0 ? <FieldError errors={field.state.meta.errors} /> : null}
                    </fieldset>
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>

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

          <DialogFooter className="items-center">
            <form.Subscribe selector={(state) => (state.values.filterEvents ? state.values.events.length : null)}>
              {(count) => (
                <span className="text-muted-foreground mr-auto text-sm">
                  {count === null ? "All events" : `${String(count)} ${count === 1 ? "event" : "events"}`}
                </span>
              )}
            </form.Subscribe>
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
