import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { LinkExternal01, RefreshCcw01, SearchLg } from "@untitledui/icons";
import { z } from "zod";

import { Button, buttonVariants } from "@vidcastx/ui/components/button";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { cn } from "@vidcastx/ui/lib/utils";

import type { WebhookDelivery, WebhookDetail } from "#app/features/developers/api/webhook-queries";
import type { PageCrumb } from "#app/lib/page-crumbs";
import { CodeBlock } from "#app/components/code-block";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { Fact, FactId, FactList } from "#app/components/facts";
import { PageHeader } from "#app/components/page-header";
import { PagePending } from "#app/components/page-pending";
import { Section } from "#app/components/section";
import { StatusBadge } from "#app/components/status-badge";
import { Steps } from "#app/components/steps";
import { env } from "#app/env";
import { useRedeliver } from "#app/features/developers/api/webhook-mutations";
import { deliveryQueryOptions, webhookQueryOptions } from "#app/features/developers/api/webhook-queries";
import { ManagersOnly } from "#app/features/developers/components/developer-page";
import { JsonTokens } from "#app/features/developers/components/json-tokens";
import { EndpointFailure } from "#app/features/developers/components/webhook-page";
import { WEBHOOK_EVENTS } from "#app/features/developers/constants/webhook-events";
import {
  attemptsLabel,
  DELIVERY_STATUS_NAMES,
  deliverySteps,
  responseLabel,
  subjectName,
} from "#app/features/developers/utils/delivery";
import { apiReferenceUrl, VERIFY_WEBHOOKS_PATH } from "#app/features/developers/utils/docs-url";
import { displayUrl } from "#app/features/developers/utils/endpoint";
import { jsonTokens } from "#app/features/developers/utils/json-tokens";
import { useActiveOrg } from "#app/features/organizations";
import { ApiError } from "#app/lib/api-error";
import { formatDateTime } from "#app/lib/format";

const HEADERS = ["Vidcastx-Event-Id", "Vidcastx-Delivery-Id", "Vidcastx-Attempt", "Vidcastx-Signature"] as const;

const SUBJECT_NAMES = {
  video: "Video",
  upload: "Upload",
  live_stream: "Live stream",
  simulcast_target: "Simulcast target",
} as const;

/** How many lines of the payload show before "Show all"; what its box holds. */
const PAYLOAD_LINES = 17;

const Envelope = z.object({ createdAt: z.coerce.date() });

/** A resend carries the event it repeats, which is older than the delivery. */
function sentAgain({ payload, createdAt }: Pick<WebhookDelivery, "payload" | "createdAt">): boolean {
  const envelope = Envelope.safeParse(payload);
  return envelope.success && createdAt.getTime() - envelope.data.createdAt.getTime() > 60_000;
}

function eventSentence(eventType: string): string | undefined {
  if (eventType === "webhook.test") return "A test event, sent by hand to check that the endpoint answers.";
  return WEBHOOK_EVENTS.find((event) => event.type === eventType)?.description;
}

/** What the receiver got back, or why there is nothing to show. */
function ResponseSection({ delivery }: { delivery: WebhookDelivery }) {
  const { lastResponseCode: code, lastResponseBody: body, lastError: error } = delivery;
  if (delivery.attemptCount === 0) return null;
  function answer(): ReactNode {
    if (body) {
      return (
        <CodeBlock header="Body" code={body}>
          <pre className="break-all whitespace-pre-wrap">
            <JsonTokens tokens={jsonTokens(body)} />
          </pre>
        </CodeBlock>
      );
    }
    if (code === null && error) return <CodeBlock header="Error" code={error} />;
    return <p className="text-muted-foreground text-sm">The answer had no body.</p>;
  }
  return (
    <Section
      title={
        <>
          Response
          <span className="text-muted-foreground font-normal">
            {code === null ? "No answer" : `HTTP ${String(code)}`}
          </span>
        </>
      }
      className="max-md:order-2"
    >
      {answer()}
    </Section>
  );
}

/** The JSON body as it is POSTed, a screenful of it until asked for all. */
function PayloadSection({ payload }: { payload: unknown }) {
  const [all, setAll] = useState(false);
  const json = JSON.stringify(payload, null, 2);
  const lines = json.split("\n").length;
  return (
    <Section
      title="Payload"
      className="max-md:order-4"
      actions={
        lines > PAYLOAD_LINES ? (
          <Button
            variant="ghost"
            aria-expanded={all}
            onClick={() => {
              setAll(!all);
            }}
          >
            {all ? "Show less" : `Show all ${String(lines)} lines`}
          </Button>
        ) : null
      }
    >
      <CodeBlock header="JSON" code={json} className={all ? "[&>div:last-child]:max-h-none" : undefined}>
        <pre className="break-all whitespace-pre-wrap">
          <JsonTokens tokens={jsonTokens(json)} />
        </pre>
      </CodeBlock>
    </Section>
  );
}

/** What the event is about, with a link where it has a page. */
function Subject({ delivery }: { delivery: WebhookDelivery }) {
  const { subject } = delivery;
  if (!subject) return null;
  const name = subjectName(delivery);
  const link = "text-brand-secondary focus-visible:ring-ring rounded-xs font-medium outline-none focus-visible:ring-2";
  function value(found: NonNullable<WebhookDelivery["subject"]>): ReactNode {
    if (found.type === "video") {
      return (
        <Link to="/videos/$videoId" params={{ videoId: found.id }} className={link}>
          {name}
        </Link>
      );
    }
    if (found.type === "live_stream") {
      return (
        <Link to="/live/$liveStreamId" params={{ liveStreamId: found.id }} className={link}>
          {name}
        </Link>
      );
    }
    return name;
  }
  return <Fact label={SUBJECT_NAMES[subject.type]}>{value(subject)}</Fact>;
}

function AboutDelivery({ delivery, maxAttempts }: { delivery: WebhookDelivery; maxAttempts: number }) {
  const { status, deliveredAt, durationMs, createdAt } = delivery;
  return (
    <Section title="About this delivery" className="max-md:order-3">
      <FactList labelWidth={84}>
        {/* A phone puts the IDs last and leaves out what the attempts above already say. */}
        <Fact label="Event ID" className="max-md:order-1">
          <FactId value={delivery.eventId} label="Copy event ID" />
        </Fact>
        <Fact label="Delivery ID" className="max-md:order-1">
          <FactId value={delivery.id} label="Copy delivery ID" />
        </Fact>
        <Subject delivery={delivery} />
        <Fact label="Created">{formatDateTime(createdAt)}</Fact>
        <Fact label="Delivered">
          {deliveredAt ? formatDateTime(deliveredAt) : status === "pending" ? "Not yet" : "No"}
        </Fact>
        <Fact label="Attempts" className="max-md:hidden">
          {attemptsLabel(delivery, maxAttempts)}
        </Fact>
        <Fact label="Response" className="max-md:hidden">
          {responseLabel(delivery)}
        </Fact>
        {durationMs === null ? null : (
          <Fact label="Duration" className="max-md:hidden">
            {durationMs.toLocaleString("en-US")} ms
          </Fact>
        )}
      </FactList>
    </Section>
  );
}

function SameEvent() {
  const url = apiReferenceUrl(env.VITE_DOCS_URL, VERIFY_WEBHOOKS_PATH);
  return (
    <Section title="Same event, more than once" className="gap-2 max-md:order-5">
      <div className="text-muted-foreground flex flex-col gap-3 text-sm">
        <p>Every attempt and resend carries the same event ID. Skip an event your server has handled.</p>
        <p>These headers come with every attempt:</p>
        <ul className="flex flex-col gap-1.5">
          {HEADERS.map((header) => (
            <li key={header}>
              <code className="font-mono text-xs">{header}</code>
            </li>
          ))}
        </ul>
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

function DeliveryView({ endpoint, delivery }: { endpoint: WebhookDetail; delivery: WebhookDelivery }) {
  const redeliver = useRedeliver(endpoint.id);
  const badge = DELIVERY_STATUS_NAMES[delivery.status];
  const crumbs: readonly PageCrumb[] = [
    { label: "Webhooks", to: "/developers/webhooks" },
    {
      label: displayUrl(endpoint.url),
      shortLabel: new URL(endpoint.url).host,
      to: "/developers/webhooks",
      webhook: endpoint.id,
    },
  ];
  const steps = deliverySteps(delivery, {
    maxAttempts: endpoint.maxAttempts,
    endpointEnabled: endpoint.enabled,
    sentAgain: sentAgain(delivery),
    now: new Date(),
  });

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <div className="w-full">
          <PageHeader
            title={delivery.eventType}
            crumbs={crumbs}
            description={eventSentence(delivery.eventType)}
            badges={<StatusBadge status={badge} className="max-md:hidden" />}
            actions={
              delivery.status === "pending" ? undefined : (
                <Button
                  variant={delivery.status === "failed" ? "default" : "outline"}
                  disabled={redeliver.isPending}
                  onClick={() => {
                    redeliver.mutate(delivery.id);
                  }}
                >
                  {redeliver.isPending ? <Spinner /> : <RefreshCcw01 />}
                  Resend
                </Button>
              )
            }
          />
        </div>
        <StatusBadge status={badge} className="md:hidden" />
      </div>

      {/* A phone reads one column, in the order the classes give; wider, the facts have their own. */}
      <div className="flex flex-col gap-10 xl:flex-row xl:items-start xl:gap-12">
        <div className="max-md:contents md:flex md:min-w-0 md:flex-col md:gap-10 xl:flex-1">
          <Section
            title={
              <>
                Attempts
                <span className="text-muted-foreground font-normal tabular-nums">
                  {attemptsLabel(delivery, endpoint.maxAttempts)}
                </span>
              </>
            }
            className="max-md:order-1"
          >
            <Steps label="Attempts" steps={steps} />
          </Section>
          <ResponseSection delivery={delivery} />
          <PayloadSection key={delivery.id} payload={delivery.payload} />
        </div>
        <div className="max-md:contents md:grid md:grid-cols-2 md:items-start md:gap-8 xl:flex xl:w-80 xl:shrink-0 xl:flex-col">
          <AboutDelivery delivery={delivery} maxAttempts={endpoint.maxAttempts} />
          <SameEvent />
        </div>
      </div>
    </>
  );
}

function DeliveryContent({ webhookId, deliveryId }: { webhookId: string; deliveryId: string }) {
  const { id: orgId } = useActiveOrg();
  const endpoint = useQuery(webhookQueryOptions(orgId, webhookId));
  const delivery = useQuery(deliveryQueryOptions(orgId, webhookId, deliveryId));

  if (endpoint.isPending || delivery.isPending) return <PagePending />;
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
  if (delivery.data === undefined) {
    const back = (
      <Link
        to="/developers/webhooks/$webhookId"
        params={{ webhookId }}
        className={cn(buttonVariants({ variant: "outline" }))}
      >
        All deliveries
      </Link>
    );
    if (delivery.error instanceof ApiError && delivery.error.status === 404) {
      const days = endpoint.data.deliveryLogDays;
      return (
        <EmptyState
          icon={SearchLg}
          title="This delivery is not in the log"
          description={days > 0 ? `Deliveries are kept for ${String(days)} days.` : undefined}
        >
          {back}
        </EmptyState>
      );
    }
    return (
      <ErrorState
        title="Could not load the delivery"
        error={delivery.error}
        note="Events are still sent."
        onRetry={() => {
          void delivery.refetch();
        }}
        action={back}
      />
    );
  }
  return <DeliveryView endpoint={endpoint.data} delivery={delivery.data} />;
}

export function DeliveryPage({ webhookId, deliveryId }: { webhookId: string; deliveryId: string }) {
  return (
    <ManagersOnly title="Webhooks" what="webhooks">
      <DeliveryContent webhookId={webhookId} deliveryId={deliveryId} />
    </ManagersOnly>
  );
}
