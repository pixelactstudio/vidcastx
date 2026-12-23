import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DotsHorizontal, Edit02, Plus, RefreshCw01, Signal01, Trash01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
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
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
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

const STATUS_DOTS = {
  idle: "bg-muted-foreground/60",
  starting: "bg-status-active",
  live: "bg-status-ready",
  retrying: "bg-status-active",
  failed: "bg-status-failed",
} as const satisfies Record<SimulcastTarget["status"], string>;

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
  const failing = target.lastError && (target.status === "retrying" || target.status === "failed");
  return (
    <li className="flex items-start gap-3 border-b py-3 last:border-b-0" data-testid="simulcast-target">
      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", STATUS_DOTS[target.status])} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
          {target.name}
          <span className="text-muted-foreground text-xs font-normal">{SIMULCAST_STATUS_LABELS[target.status]}</span>
          {target.enabled ? null : <Badge variant="outline">Disabled</Badge>}
        </p>
        <p className="text-muted-foreground truncate font-mono text-xs" title={target.url}>
          {target.url} · key {target.streamKeyHint}
        </p>
        {failing ? <p className="text-destructive text-xs">{target.lastError}</p> : null}
      </div>
      {canManage ? (
        <div className="flex shrink-0 items-center gap-1">
          {target.status === "failed" ? (
            <Button variant="outline" size="sm" aria-label={`Fix ${target.name}`} onClick={onEdit}>
              Fix
            </Button>
          ) : null}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${target.name}`} />}
            >
              <DotsHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {target.status === "failed" ? (
                <DropdownMenuItem onClick={onReconnect}>
                  <RefreshCw01 />
                  Reconnect
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem onClick={onEdit}>
                <Edit02 />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash01 />
                Remove
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </li>
  );
}

/**
 * The stream page's simulcast section: the platforms the stream is
 * forwarded to while it is live, each with its forwarding status. Owners
 * and admins add, edit and remove them (they hold stream keys).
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
    <Card>
      <CardHeader>
        <CardTitle>Simulcast</CardTitle>
        <CardDescription>
          Forward this stream, without re-encoding, to YouTube, Twitch or any RTMP server while it is live.
        </CardDescription>
        {canManage ? (
          <CardAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setForm({ target: null });
              }}
            >
              <Plus />
              Add target
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {targets.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {targets.isError ? (
          <ErrorState
            title="Could not load the simulcast targets"
            error={targets.error}
            onRetry={() => {
              void targets.refetch();
            }}
          />
        ) : null}
        {targets.data?.length === 0 ? (
          <EmptyState
            bare
            icon={Signal01}
            title="No simulcast targets"
            description="This stream plays only through Vidcastx."
          />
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
      </CardContent>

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
        title="Remove this simulcast target?"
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
    </Card>
  );
}
