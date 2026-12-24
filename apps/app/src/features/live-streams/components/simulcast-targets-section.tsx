import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, DotsVertical, Edit01, Plus, RefreshCw01, Trash01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { cn } from "@vidcastx/ui/lib/utils";

import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { StatusBadge } from "#app/components/status-badge";
import { env } from "#app/env";
import {
  useCreateSimulcastTarget,
  useDeleteSimulcastTarget,
  useReconnectSimulcastTarget,
  useUpdateSimulcastTarget,
} from "#app/features/live-streams/api/simulcast-mutations";
import { simulcastTargetsQueryOptions } from "#app/features/live-streams/api/simulcast-queries";
import { SimulcastTargetDialog } from "#app/features/live-streams/components/simulcast-target-dialog";
import { toSimulcastBody, toSimulcastPatch } from "#app/features/live-streams/utils/simulcast-form";
import { SIMULCAST_STATUS_LABELS } from "#app/features/live-streams/utils/simulcast-status";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

/** Idle and live are how it goes; only what needs a look gets a badge. */
function TargetStatus({ target }: { target: SimulcastTarget }) {
  if (!target.enabled) return <StatusBadge status="Disabled" />;
  const label = SIMULCAST_STATUS_LABELS[target.status];
  if (label === "Idle" || label === "Live") return <span className="text-secondary-foreground">{label}</span>;
  return <StatusBadge status={label} />;
}

function TargetRow({
  target,
  canManage,
  onEdit,
  onDelete,
  onReconnect,
}: {
  target: SimulcastTarget;
  canManage: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onReconnect: () => void;
}) {
  const failing = target.status === "retrying" || target.status === "failed";
  return (
    <li
      className="border-border flex flex-col gap-1 border-b py-3 first:pt-0 last:border-b-0"
      data-testid="simulcast-target"
    >
      <div className="flex min-h-6 items-center gap-2">
        <p className="text-foreground min-w-0 flex-1 truncate font-medium">{target.name}</p>
        <TargetStatus target={target} />
        {canManage && target.status === "failed" ? (
          <Button variant="ghost" size="icon-xs" aria-label={`Reconnect ${target.name}`} onClick={onReconnect}>
            <RefreshCw01 />
          </Button>
        ) : null}
        {canManage ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-xs" aria-label={`Actions for ${target.name}`} />}
            >
              <DotsVertical />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onEdit}>
                <Edit01 />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash01 />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
      <p className="text-muted-foreground truncate font-mono text-xs" title={target.url}>
        {target.url}
      </p>
      {failing && target.lastError ? (
        <p className={cn("text-xs", target.status === "failed" ? "text-destructive" : "text-muted-foreground")}>
          {target.lastError}
        </p>
      ) : null}
    </li>
  );
}

function LoadFailure({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <div role="alert" className="flex gap-2">
        <AlertCircle aria-hidden className="text-destructive size-5 shrink-0" />
        <span className="flex flex-col">
          <span className="text-foreground font-medium">Could not load the targets</span>
          <span className="text-muted-foreground">The server did not answer. The stream itself is not affected.</span>
        </span>
      </div>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

/**
 * The platforms the stream is forwarded to while it is live, each with its
 * forwarding status. Owners and admins add, edit and remove them (they hold
 * stream keys).
 */
export function SimulcastTargetsSection({ liveStreamId }: { liveStreamId: string }) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const targets = useQuery(simulcastTargetsQueryOptions(orgId, liveStreamId));
  const create = useCreateSimulcastTarget(liveStreamId);
  const update = useUpdateSimulcastTarget(liveStreamId);
  const remove = useDeleteSimulcastTarget(liveStreamId);
  const reconnect = useReconnectSimulcastTarget(liveStreamId);

  const [form, setForm] = useState<{ target: SimulcastTarget | null } | null>(null);
  const [deleting, setDeleting] = useState<SimulcastTarget | null>(null);
  const editing = form?.target ?? null;

  return (
    <section aria-label="Simulcast" className="border-border flex flex-col gap-4 rounded-xl border p-5 text-sm">
      <div className="flex flex-col gap-0.5">
        <h2 className="text-foreground text-base font-semibold">Simulcast</h2>
        <p className="text-muted-foreground">
          Forward this stream to YouTube, Twitch or any RTMP server while it is live.
        </p>
      </div>
      {targets.isPending ? <Skeleton className="h-16 w-full" /> : null}
      {targets.isLoadingError ? (
        <LoadFailure
          onRetry={() => {
            void targets.refetch();
          }}
        />
      ) : null}
      {targets.data?.length === 0 ? (
        <p className="text-muted-foreground">This stream plays only through {env.VITE_PRODUCT_NAME}.</p>
      ) : null}
      {targets.data && targets.data.length > 0 ? (
        <ul aria-label="Simulcast targets">
          {targets.data.map((target) => (
            <TargetRow
              key={target.id}
              target={target}
              canManage={canManage}
              onEdit={() => {
                setForm({ target });
              }}
              onDelete={() => {
                setDeleting(target);
              }}
              onReconnect={() => {
                reconnect.mutate(target.id);
              }}
            />
          ))}
        </ul>
      ) : null}
      {canManage && targets.data ? (
        <Button
          variant="outline"
          className="self-start"
          onClick={() => {
            setForm({ target: null });
          }}
        >
          <Plus />
          Add target
        </Button>
      ) : null}

      <SimulcastTargetDialog
        open={form !== null}
        onOpenChange={(open) => {
          if (!open) setForm(null);
        }}
        target={editing}
        onSubmit={async (values) =>
          editing
            ? update.mutateAsync({ targetId: editing.id, patch: toSimulcastPatch(values) })
            : create.mutateAsync(toSimulcastBody(values))
        }
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        title={`Remove “${deleting?.name ?? ""}”?`}
        description="The stream stops being forwarded to it, and its stream key is deleted."
        confirmLabel="Remove target"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </section>
  );
}
