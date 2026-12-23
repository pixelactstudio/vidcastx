import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { Switch } from "@vidcastx/ui/components/switch";

import type { WebhookBody, WebhookFormValues } from "#app/features/developers/utils/webhook-form";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { RadioCards } from "#app/components/radio-cards";
import { SaveBar } from "#app/components/save-bar";
import { SettingRow } from "#app/components/setting-row";
import { SettingsSection } from "#app/components/settings-section";
import { env } from "#app/env";
import { useCreateWebhook, useUpdateWebhook } from "#app/features/developers/api/webhook-mutations";
import { webhookQueryOptions } from "#app/features/developers/api/webhook-queries";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { EventPicker } from "#app/features/developers/components/event-picker";
import { EndpointFailure } from "#app/features/developers/components/webhook-page";
import { endpointCrumb, urlProblem } from "#app/features/developers/utils/endpoint";
import { keepNewSecret } from "#app/features/developers/utils/new-secret";
import { emptyWebhookForm, toWebhookBody, webhookFormFromEndpoint } from "#app/features/developers/utils/webhook-form";
import { WebhookFormSchema } from "#app/features/developers/validator/developers-schema";
import { WebhookPending } from "#app/features/developers/components/webhook-pending";
import { useActiveOrg } from "#app/features/organizations";

const FORM_ID = "webhook-form";

const EVENT_CHOICES = [
  { value: "all", label: "All events", hint: "Every event is sent, including ones added later." },
  { value: "selected", label: "Selected events", hint: "Only the events you choose from the list." },
] as const;

const Message = z.object({ message: z.string() });

/** The first words of a field's validation errors. */
function firstMessage(errors: readonly unknown[]): string | undefined {
  return errors.map((error) => Message.safeParse(error).data?.message).find((message) => message !== undefined);
}

/** Where the form leads once it is done with: the endpoint's page, or the list. */
type Exit = { webhookId: string } | "list";

interface FormProps {
  initial: WebhookFormValues;
  /** The endpoint being edited; nothing while one is added. */
  webhookId?: string;
  title: string;
  crumbs: readonly PageCrumb[];
}

function WebhookForm({ initial, webhookId, title, crumbs }: FormProps) {
  const navigate = useNavigate();
  const create = useCreateWebhook();
  const update = useUpdateWebhook(webhookId ?? "");
  const [refused, setRefused] = useState<{ url: string; message: string } | null>(null);
  const [exit, setExit] = useState<Exit | null>(null);
  const adding = webhookId === undefined;

  async function save(body: WebhookBody, switched: boolean): Promise<Exit> {
    if (webhookId !== undefined) {
      const { enabled, ...rest } = body;
      // Sent only when somebody used the switch: the endpoint may have been turned off since the page opened.
      await update.mutateAsync(switched ? { ...rest, enabled } : rest);
      return { webhookId };
    }
    const created = await create.mutateAsync(body);
    keepNewSecret(created.id, created.secret);
    return { webhookId: created.id };
  }

  const form = useAppForm({
    defaultValues: initial,
    validators: { onSubmit: WebhookFormSchema },
    onSubmit: async ({ value, formApi }) => {
      const body = toWebhookBody(value);
      try {
        setExit(await save(body, formApi.getFieldMeta("enabled")?.isDirty === true));
      } catch (error) {
        // The mutation shows every other failure in a toast; the page stays so the address can be fixed.
        console.error("webhook form submit failed", error);
        const message = urlProblem(error);
        if (message !== null) setRefused({ url: body.url, message });
      }
    },
  });

  // Left in an effect, so the save bar has already stopped asking about unsaved changes.
  useEffect(() => {
    if (exit === null) return;
    void (exit === "list"
      ? navigate({ to: "/developers/webhooks" })
      : navigate({ to: "/developers/webhooks/$webhookId", params: exit }));
  }, [exit, navigate]);

  return (
    <>
      <PageHeader title={title} crumbs={crumbs} />
      <form
        id={FORM_ID}
        noValidate
        className="flex flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <SettingsSection
          title="Endpoint"
          description={`Where ${env.VITE_PRODUCT_NAME} sends the events, as a signed JSON POST.`}
          // On a phone the fields speak for themselves.
          className="max-md:border-b-0 max-md:pt-0 max-md:pb-6 max-md:[&>div:first-child]:sr-only"
        >
          <form.Subscribe selector={(state) => state.values.url}>
            {(url) => (
              <form.AppField name="url">
                {(field) => (
                  <field.TextField
                    label="Endpoint URL"
                    placeholder="https://example.com/webhooks"
                    description="A public address that answers within 10 seconds."
                    error={refused?.url === url.trim() ? refused.message : undefined}
                  />
                )}
              </form.AppField>
            )}
          </form.Subscribe>
          <form.AppField name="description">
            {(field) => <field.TextField label="Description (optional)" placeholder="Production" />}
          </form.AppField>
          <form.Field name="enabled">
            {(field) => (
              <SettingRow
                title="Enabled"
                htmlFor={field.name}
                description="Turned off, it receives nothing. Missed events are not kept."
              >
                <Switch
                  id={field.name}
                  checked={field.state.value}
                  onCheckedChange={(checked) => {
                    field.handleChange(checked);
                  }}
                />
              </SettingRow>
            )}
          </form.Field>
        </SettingsSection>

        <SettingsSection
          title={
            <>
              <span className="md:hidden">Events to send</span>
              <span className="max-md:hidden">Events</span>
            </>
          }
          description={<span className="max-md:hidden">What this endpoint is told about.</span>}
          className="max-md:pt-0"
          wide
        >
          <form.Field name="filterEvents">
            {(field) => (
              <RadioCards
                id="webhook-events"
                label="Events"
                hideLabel
                className="md:grid-cols-2"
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
                    <EventPicker
                      value={field.state.value}
                      onChange={(events) => {
                        field.handleChange(events);
                      }}
                      error={firstMessage(field.state.meta.errors)}
                    />
                  )}
                </form.Field>
              ) : null
            }
          </form.Subscribe>
        </SettingsSection>
      </form>

      <form.Subscribe selector={(state) => [!state.isDefaultValue, state.isSubmitting] as const}>
        {([changed, saving]) => (
          <SaveBar
            form={FORM_ID}
            dirty={changed && exit === null}
            saving={saving}
            // A new endpoint's form always shows where it ends.
            open={adding || (changed && exit === null)}
            message={adding ? "Next you see the signing secret. It is shown once." : undefined}
            discardLabel={adding ? "Cancel" : "Discard"}
            saveLabel={adding ? "Add webhook" : "Save changes"}
            onDiscard={() => {
              if (adding) setExit("list");
              else form.reset();
            }}
          />
        )}
      </form.Subscribe>
    </>
  );
}

const LIST_CRUMB: PageCrumb = { label: "Webhooks", to: "/developers/webhooks" };

function EditWebhookContent({ webhookId }: { webhookId: string }) {
  const { id: orgId } = useActiveOrg();
  const endpoint = useQuery(webhookQueryOptions(orgId, webhookId));

  if (endpoint.isPending) return <WebhookPending />;
  if (endpoint.data === undefined) {
    return (
      <EndpointFailure
        error={endpoint.error}
        onRetry={() => {
          void endpoint.refetch();
        }}
      />
    );
  }

  return (
    <WebhookForm
      key={webhookId}
      webhookId={webhookId}
      initial={webhookFormFromEndpoint(endpoint.data)}
      title="Edit webhook"
      crumbs={[LIST_CRUMB, endpointCrumb(endpoint.data)]}
    />
  );
}

export function NewWebhookPage() {
  return (
    <ManagersOnly title="Add a webhook" what="webhooks">
      <WebhookForm initial={emptyWebhookForm()} title="Add a webhook" crumbs={[LIST_CRUMB]} />
    </ManagersOnly>
  );
}

export function EditWebhookPage({ webhookId }: { webhookId: string }) {
  return (
    <ManagersOnly title="Edit webhook" what="webhooks">
      <EditWebhookContent webhookId={webhookId} />
    </ManagersOnly>
  );
}
