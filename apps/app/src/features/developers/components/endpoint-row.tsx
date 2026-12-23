import { MoreHorizontal, Pencil, RotateCw, Trash2, Webhook } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent } from "@vidcastx/ui/components/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Switch } from "@vidcastx/ui/components/switch";
import { cn } from "@vidcastx/ui/lib/utils";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { EndpointHealth } from "#app/features/developers/utils/endpoint-health";
import { RelativeDate } from "#app/components/relative-date";
import { endpointHealth } from "#app/features/developers/utils/endpoint-health";

const TONES: Record<EndpointHealth["tone"], { text: string; dot: string }> = {
  success: { text: "text-foreground", dot: "bg-success" },
  warning: { text: "text-warning", dot: "bg-warning" },
  destructive: { text: "text-destructive", dot: "bg-destructive" },
  muted: { text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

interface EndpointRowProps {
  endpoint: WebhookEndpoint;
  /** Its delivery log is the one open below. */
  selected: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onEdit: () => void;
  onDeliveries: () => void;
  onRotate: () => void;
  onDelete: () => void;
}

/** The last day's delivery health, and when something was last sent. */
function Health({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { label, tone } = endpointHealth(endpoint);
  return (
    <div className="flex flex-col gap-0.5">
      <p className={cn("flex items-center gap-1.5 text-sm font-medium", TONES[tone].text)}>
        <span className={cn("size-2 shrink-0 rounded-full", TONES[tone].dot)} aria-hidden />
        {label}
      </p>
      <p className="text-muted-foreground text-xs">
        {endpoint.lastDeliveryAt ? (
          <>
            Last delivery <RelativeDate value={endpoint.lastDeliveryAt} />
          </>
        ) : (
          "No deliveries yet"
        )}
      </p>
    </div>
  );
}

export function EndpointRow({
  endpoint,
  selected,
  onEnabledChange,
  onEdit,
  onDeliveries,
  onRotate,
  onDelete,
}: EndpointRowProps) {
  return (
    <Card className={cn(selected && "border-primary")}>
      <CardContent className="flex flex-wrap items-center gap-4">
        <span className="bg-secondary text-secondary-foreground flex size-10 shrink-0 items-center justify-center rounded-lg border">
          <Webhook className="size-5" aria-hidden />
        </span>
        <div className="flex min-w-0 flex-1 basis-64 flex-col gap-1.5">
          <p className="truncate font-mono text-sm font-medium" title={endpoint.url}>
            {endpoint.url}
          </p>
          {endpoint.disabledReason ? <p className="text-destructive text-sm">{endpoint.disabledReason}</p> : null}
          <div className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-sm">
            {endpoint.description ? (
              <>
                <span>{endpoint.description}</span>
                <span aria-hidden>·</span>
              </>
            ) : null}
            {endpoint.events.length === 0 ? (
              <Badge variant="secondary">All events</Badge>
            ) : (
              endpoint.events.map((event) => (
                <Badge key={event} variant="secondary" className="font-mono">
                  {event}
                </Badge>
              ))
            )}
          </div>
        </div>
        <Health endpoint={endpoint} />
        <div className="flex shrink-0 items-center gap-3">
          <Switch
            aria-label={`Enabled: ${endpoint.url}`}
            checked={endpoint.enabled}
            onCheckedChange={onEnabledChange}
          />
          <Button variant={selected ? "outline" : "ghost"} aria-pressed={selected} onClick={onDeliveries}>
            Deliveries
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${endpoint.url}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onClick={onEdit}>
                <Pencil />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onRotate}>
                <RotateCw />
                Rotate secret
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </CardContent>
    </Card>
  );
}
