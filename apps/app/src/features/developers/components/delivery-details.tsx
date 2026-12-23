import { RefreshCcw01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent } from "@vidcastx/ui/components/card";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import { CopyButton } from "#app/components/copy-button";
import { useRedeliver } from "#app/features/developers/api/webhook-mutations";
import { JsonCode, JsonTokens } from "#app/features/developers/components/json-code";
import { responseSummary } from "#app/features/developers/utils/delivery-status";
import { formatDeliveryTime } from "#app/features/developers/utils/delivery-time";
import { jsonTokens } from "#app/features/developers/utils/json-tokens";
import { formatUntil } from "#app/features/developers/utils/until";

interface DeliveryDetailsProps {
  webhookId: string;
  delivery: WebhookDelivery;
  maxAttempts: number;
}

/** What one delivery sent and got back: its event, its attempts, the exact JSON body and the receiver's answer. */
export function DeliveryDetails({ webhookId, delivery, maxAttempts }: DeliveryDetailsProps) {
  const redeliver = useRedeliver(webhookId);
  const payload = JSON.stringify(delivery.payload, null, 2);
  const sent = delivery.attemptCount > 0;
  const failed = sent && delivery.status !== "succeeded";
  return (
    <Card role="region" aria-label="Delivery details">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col">
            <h3 className="font-mono text-base font-medium">{delivery.eventType}</h3>
            <p className="text-muted-foreground text-xs">
              <span className="font-mono">{delivery.eventId}</span> · attempt {delivery.attemptCount} of {maxAttempts}
            </p>
          </div>
          {delivery.status === "pending" ? null : (
            <Button
              variant="outline"
              disabled={redeliver.isPending}
              onClick={() => {
                redeliver.mutate(delivery.id);
              }}
            >
              {redeliver.isPending ? <Spinner /> : <RefreshCcw01 />}
              Resend
            </Button>
          )}
        </div>
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 border-t pt-4 text-sm">
          {delivery.nextAttemptAt ? (
            <>
              <dt className="text-muted-foreground">Next attempt</dt>
              <dd>
                {formatUntil(delivery.nextAttemptAt, Date.now())} ({formatDeliveryTime(delivery.nextAttemptAt)})
              </dd>
            </>
          ) : (
            <>
              <dt className="text-muted-foreground">Delivered</dt>
              <dd>{delivery.deliveredAt ? formatDeliveryTime(delivery.deliveredAt) : "Not yet"}</dd>
            </>
          )}
          {sent ? (
            <>
              <dt className="text-muted-foreground">Response</dt>
              <dd className={failed ? "text-destructive" : undefined}>
                {responseSummary(delivery.lastResponseCode, delivery.durationMs)}
                {delivery.lastError ? <p>{delivery.lastError}</p> : null}
              </dd>
            </>
          ) : null}
          <dt className="text-muted-foreground">Signature</dt>
          <dd className="font-mono break-all">Vidcastx-Signature: t=…,v1=…</dd>
        </dl>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-muted-foreground text-xs font-medium">Payload</p>
            <CopyButton value={payload} label="Copy payload" />
          </div>
          <JsonCode className="max-h-72">
            <JsonTokens tokens={jsonTokens(payload)} />
          </JsonCode>
        </div>
        {delivery.lastResponseBody ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-muted-foreground text-xs font-medium">Response body</p>
            <JsonCode className="max-h-40">{delivery.lastResponseBody}</JsonCode>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
