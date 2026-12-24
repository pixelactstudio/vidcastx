import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { LinkExternal01, RefreshCcw01, Trash01 } from "@untitledui/icons";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Checkbox } from "@vidcastx/ui/components/checkbox";
import { DropdownMenuItem, DropdownMenuSeparator } from "@vidcastx/ui/components/dropdown-menu";
import { Label } from "@vidcastx/ui/components/label";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { DeliveryFilters, WebhookDetail } from "#app/features/developers/api/webhook-queries";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { ErrorState } from "#app/components/error-state";
import { Fact, FactId, FactList } from "#app/components/facts";
import { Notice } from "#app/components/notice";
import { PageHeader } from "#app/components/page-header";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import {
  useRetryFailedDeliveries,
  useSendTestEvent,
  useSetWebhookEnabled,
} from "#app/features/developers/api/webhook-mutations";
import { webhookQueryOptions } from "#app/features/developers/api/webhook-queries";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { RowMenu } from "#app/features/developers/components/row-menu";
import { WebhookDeliveries } from "#app/features/developers/components/webhook-deliveries";
import {
  DeleteWebhookDialog,
  RotateSecretDialog,
  SigningSecretDialog,
} from "#app/features/developers/components/webhook-dialogs";
import { WebhookPending } from "#app/features/developers/components/webhook-pending";
import { WebhooksOff } from "#app/features/developers/components/webhooks-page";
import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { apiReferenceUrl, VERIFY_WEBHOOKS_PATH } from "#app/features/developers/utils/docs-url";
import { coveredEvents, displayUrl, endpointStatus, webhooksTurnedOff } from "#app/features/developers/utils/endpoint";
import { forgetNewSecret, peekNewSecret } from "#app/features/developers/utils/new-secret";
import { useActiveOrg } from "#app/features/organizations";
import { formatDay, formatDayShort } from "#app/lib/format";

const LIST_CRUMBS: readonly PageCrumb[] = [{ label: "Webhooks", to: "/developers/webhooks" }];

/** "3 deliveries wait…", "1 delivery waits…". */
function waitingTitle(count: number): string {
  return count === 1
    ? "1 delivery waits for its next attempt"
    : `${String(count)} deliveries wait for their next attempt`;
}

/** What the server last got back, as a sentence about now. */
function answer(endpoint: WebhookDetail): string {
  const code = endpoint.lastFailure?.responseCode;
  return code ? `The server answers with HTTP ${String(code)}.` : "The server does not answer.";
}

function FailingNotice({ endpoint }: { endpoint: WebhookDetail & { failingSince: Date } }) {
  const retry = useRetryFailedDeliveries(endpoint.id);
  const { turnsOffAt, failingSince } = endpoint;
  const resend = (className: string) => (
    <Button
      variant="outline"
      className={className}
      disabled={retry.isPending}
      onClick={() => {
        retry.mutate();
      }}
    >
      {retry.isPending ? <Spinner /> : null}
      Resend failed
    </Button>
  );
  const resendable = endpoint.failedEvents > 0;
  return (
    <div className="flex flex-col gap-2">
      <Notice
        kind="error"
        title={
          <>
            Deliveries have failed since <span className="md:hidden">{formatDayShort(failingSince)}</span>
            <span className="max-md:hidden">{formatDay(failingSince)}</span>
          </>
        }
        action={resendable ? resend("max-md:hidden") : undefined}
      >
        {answer(endpoint)}
        {turnsOffAt ? (
          <>
            {" "}
            If this goes on until {formatDayShort(turnsOffAt)}, the endpoint is turned off
            <span className="max-md:hidden">, and owners and admins get an email</span>.
          </>
        ) : null}
      </Notice>
      {resendable ? resend("h-11 w-full md:hidden") : null}
    </div>
  );
}

/** Why an endpoint is off, and the way to turn it on. */
function OffNotice({ endpoint, onTurnOn }: { endpoint: WebhookDetail; onTurnOn: () => void }) {
  const failure = endpoint.lastFailure;
  const turnOn = (
    <Button variant="outline" onClick={onTurnOn}>
      Turn on
    </Button>
  );
  // Turned off by a person, not by failing deliveries.
  if (!endpoint.disabledReason) {
    return (
      <Notice title="This endpoint is turned off" action={turnOn}>
        It receives nothing. Missed events are not kept.
      </Notice>
    );
  }
  // Today the short date is a time: "at 2:14 PM", not "on".
  const preposition = failure && new Date(failure.at).toDateString() === new Date().toDateString() ? "at" : "on";
  const last =
    failure &&
    `The last answer was ${failure.responseCode ? `HTTP ${String(failure.responseCode)}` : "none"} ${preposition} ${formatDayShort(failure.at)}. `;
  return (
    <Notice kind="error" title={endpoint.disabledReason} action={turnOn}>
      {last}Nothing has been sent since, and events in the meantime were not kept for this endpoint.
    </Notice>
  );
}

function EndpointNotice({ endpoint, onTurnOn }: { endpoint: WebhookDetail; onTurnOn: () => void }) {
  const { failingSince, retrying, maxAttempts } = endpoint;
  if (!endpoint.enabled) return <OffNotice endpoint={endpoint} onTurnOn={onTurnOn} />;
  if (failingSince) return <FailingNotice endpoint={{ ...endpoint, failingSince }} />;
  if (retrying === 0) return null;
  return (
    <Notice kind="warning" title={waitingTitle(retrying)}>
      {answer(endpoint)} Each delivery is tried up to {maxAttempts} times in 24 hours.
    </Notice>
  );
}

/** Asks before an endpoint receives again, and whether to send what it missed. */
function TurnOnDialog({ endpoint, open, onClose }: { endpoint: WebhookDetail; open: boolean; onClose: () => void }) {
  const setEnabled = useSetWebhookEnabled();
  const retry = useRetryFailedDeliveries(endpoint.id);
  const [resend, setResend] = useState(true);
  const failed = endpoint.failedEvents;

  async function turnOn() {
    try {
      await setEnabled.mutateAsync({ webhookId: endpoint.id, enabled: true });
    } catch (error) {
      // The mutation shows the toast; the dialog stays for another try.
      console.error("turning the webhook on failed", error);
      return;
    }
    if (resend && failed > 0) retry.mutate();
    onClose();
  }

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title="Turn this endpoint on?"
      description={`New events are sent to ${displayUrl(endpoint.url)} again. Its count of failing days starts from zero.`}
      confirmLabel="Turn on"
      pending={setEnabled.isPending}
      onConfirm={() => {
        void turnOn();
      }}
    >
      {failed > 0 ? (
        <Label className="flex cursor-pointer items-start gap-3">
          <Checkbox
            className="mt-0.5"
            checked={resend}
            onCheckedChange={(checked) => {
              setResend(checked);
            }}
          />
          <span className="flex flex-col">
            <span className="text-foreground text-sm font-medium">
              Resend the {failed === 1 ? "event" : `${String(failed)} events`} that failed
            </span>
            <span className="text-muted-foreground text-sm font-normal">
              Each is sent as a new delivery with the same event ID.
            </span>
          </span>
        </Label>
      ) : null}
    </ConfirmDialog>
  );
}

function SubscribedEvents({ endpoint }: { endpoint: WebhookDetail }) {
  const all = endpoint.events.length === 0;
  const events = coveredEvents(endpoint.events);
  return (
    <Section
      title={
        <>
          Events
          <span className="text-muted-foreground font-normal tabular-nums">
            {all ? "All" : `${String(events.length)} of ${String(WEBHOOK_EVENT_TYPES.length)}`}
          </span>
        </>
      }
      className="gap-2"
    >
      {all ? (
        <p className="text-muted-foreground text-sm">Every event is sent, including ones added later.</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {events.map((event) => (
            <li key={event}>
              <code className="text-muted-foreground font-mono text-xs break-all">{event}</code>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

function HowDeliveriesWork({ endpoint }: { endpoint: WebhookDetail }) {
  const url = apiReferenceUrl(env.VITE_DOCS_URL, VERIFY_WEBHOOKS_PATH);
  const days = endpoint.turnsOffAfterDays;
  return (
    <Section title="How deliveries work" className="gap-2">
      <div className="text-muted-foreground flex flex-col gap-3 text-sm">
        <p>
          An answer from 200 to 299 within 10 seconds counts as delivered. Anything else is tried again, up to{" "}
          {endpoint.maxAttempts} times in 24 hours: after 30 seconds at first, then with longer waits, up to an hour.
        </p>
        {days > 0 ? (
          <p>
            When deliveries keep failing for {days} {days === 1 ? "day" : "days"}, the endpoint is turned off.
          </p>
        ) : null}
        {url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="text-brand-secondary focus-visible:ring-ring flex w-fit items-center gap-1.5 rounded-xs font-semibold underline-offset-4 outline-none hover:underline focus-visible:ring-2 pointer-coarse:min-h-11"
          >
            Check signatures
            <LinkExternal01 className="size-4" />
          </a>
        ) : null}
      </div>
    </Section>
  );
}

function AboutEndpoint({ endpoint }: { endpoint: WebhookDetail }) {
  const rate = endpoint.successRate24h;
  return (
    <Section title="About">
      <CopyField id="endpoint-url" label="Endpoint URL" value={endpoint.url} />
      <FactList labelWidth={96}>
        {endpoint.description ? <Fact label="Description">{endpoint.description}</Fact> : null}
        <Fact label="Endpoint ID">
          <FactId value={endpoint.id} label="Copy endpoint ID" />
        </Fact>
        <Fact label="Created">{formatDay(endpoint.createdAt)}</Fact>
        {/* Rounded down, so "100%" only ever means every one. */}
        {rate === null ? null : <Fact label="Last 24 hours">{Math.floor(rate * 100)}% delivered</Fact>}
      </FactList>
    </Section>
  );
}

interface WebhookPageProps {
  webhookId: string;
  filters: DeliveryFilters;
  onFiltersChange: (filters: DeliveryFilters) => void;
}

function EndpointView({ endpoint, filters, onFiltersChange }: WebhookPageProps & { endpoint: WebhookDetail }) {
  const navigate = useNavigate();
  const sendTest = useSendTestEvent(endpoint.id);
  const [dialog, setDialog] = useState<"rotate" | "delete" | "turn-on" | null>(null);
  // Handed over by the form that added the endpoint.
  const [newSecret, setNewSecret] = useState(() => peekNewSecret(endpoint.id));
  const params = { webhookId: endpoint.id };
  // Before the first delivery the empty log carries the test button.
  const sent = endpoint.lastDeliveryAt !== null;
  const close = () => {
    setDialog(null);
  };

  return (
    <>
      <PageHeader
        title={displayUrl(endpoint.url)}
        crumbs={LIST_CRUMBS}
        badges={<StatusBadge status={endpointStatus(endpoint)} />}
        actions={
          <>
            {sent ? (
              <Button
                variant="outline"
                disabled={!endpoint.enabled || sendTest.isPending}
                onClick={() => {
                  sendTest.mutate();
                }}
              >
                {sendTest.isPending ? <Spinner /> : null}
                Send test event
              </Button>
            ) : null}
            <Link
              to="/developers/webhooks/$webhookId/edit"
              params={params}
              className={cn(buttonVariants({ variant: "outline" }), "max-md:flex-none!")}
            >
              Edit
            </Link>
            <RowMenu label="More actions" variant="outline">
              <DropdownMenuItem
                onClick={() => {
                  setDialog("rotate");
                }}
              >
                <RefreshCcw01 />
                Rotate secret
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setDialog("delete");
                }}
              >
                <Trash01 />
                Delete
              </DropdownMenuItem>
            </RowMenu>
          </>
        }
      />

      <EndpointNotice
        endpoint={endpoint}
        onTurnOn={() => {
          setDialog("turn-on");
        }}
      />

      {/* Under 1280px the facts go below the log, two columns beside each other where they fit. */}
      <div className="flex flex-col gap-10 xl:flex-row xl:items-start xl:gap-12">
        <div className="min-w-0 xl:flex-1">
          <WebhookDeliveries endpoint={endpoint} filters={filters} onChange={onFiltersChange} />
        </div>
        <div className="grid min-w-0 items-start gap-8 md:grid-cols-2 xl:w-80 xl:shrink-0 xl:grid-cols-1">
          <AboutEndpoint endpoint={endpoint} />
          <div className="flex min-w-0 flex-col gap-8">
            <SubscribedEvents endpoint={endpoint} />
            <HowDeliveriesWork endpoint={endpoint} />
          </div>
        </div>
      </div>

      <TurnOnDialog endpoint={endpoint} open={dialog === "turn-on"} onClose={close} />
      <RotateSecretDialog endpoint={dialog === "rotate" ? endpoint : null} onClose={close} />
      <DeleteWebhookDialog
        endpoint={dialog === "delete" ? endpoint : null}
        onClose={close}
        onDeleted={() => {
          void navigate({ to: "/developers/webhooks" });
        }}
      />
      <SigningSecretDialog
        secret={newSecret}
        title="Your signing secret"
        description="Verify the signature of every delivery with this secret."
        onClose={() => {
          forgetNewSecret();
          setNewSecret(null);
        }}
      />
    </>
  );
}

/** What stands where an endpoint could not be read: the server has no webhooks, or a failure with a way back. */
export function EndpointFailure({ error, onRetry }: { error: unknown; onRetry: () => void }): ReactNode {
  if (webhooksTurnedOff(error)) return <WebhooksOff />;
  return (
    <ErrorState
      title="Could not load the webhook"
      error={error}
      onRetry={onRetry}
      action={
        <Link to="/developers/webhooks" className={cn(buttonVariants({ variant: "outline" }))}>
          All webhooks
        </Link>
      }
    />
  );
}

function EndpointContent(props: WebhookPageProps) {
  const { id: orgId } = useActiveOrg();
  const endpoint = useQuery(webhookQueryOptions(orgId, props.webhookId));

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
  return <EndpointView key={props.webhookId} {...props} endpoint={endpoint.data} />;
}

export function WebhookPage(props: WebhookPageProps) {
  return (
    <ManagersOnly title="Webhooks" what="webhooks">
      <EndpointContent {...props} />
    </ManagersOnly>
  );
}
