import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus, Radio, RotateCw, Trash2 } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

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
import { SIMULCAST_STATUS_LABELS, simulcastBadgeVariant } from "#app/features/live-streams/utils/simulcast-status";
import { useActiveOrg, useCanManage } from "#app/features/organizations";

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
  return (
    <li className="flex items-start justify-between gap-3 border-b py-3 last:border-b-0" data-testid="simulcast-target">
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{target.name}</p>
          <Badge variant={simulcastBadgeVariant(target.status)}>{SIMULCAST_STATUS_LABELS[target.status]}</Badge>
          {target.enabled ? null : <Badge variant="outline">Disabled</Badge>}
        </div>
        <p className="text-muted-foreground truncate font-mono text-xs" title={target.url}>
          {target.url} · key {target.streamKeyHint}
        </p>
        {target.lastError && (target.status === "retrying" || target.status === "failed") ? (
          <p className="text-destructive text-xs">{target.lastError}</p>
        ) : null}
      </div>
      {canManage ? (
        <div className="flex shrink-0 items-center gap-1">
          {target.status === "failed" ? (
            <Button variant="outline" size="icon-sm" aria-label={`Reconnect ${target.name}`} onClick={onReconnect}>
              <RotateCw />
            </Button>
          ) : null}
          <Button variant="outline" size="icon-sm" aria-label={`Edit ${target.name}`} onClick={onEdit}>
            <Pencil />
          </Button>
          <Button variant="outline" size="icon-sm" aria-label={`Remove ${target.name}`} onClick={onDelete}>
            <Trash2 />
          </Button>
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
    <Card className="max-w-3xl">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <CardTitle>Simulcast</CardTitle>
          <CardDescription>
            Forward this stream, without re-encoding, to YouTube, Twitch or any RTMP server while it is live.
          </CardDescription>
        </div>
        {canManage ? (
          <Button
            size="sm"
            onClick={() => {
              setForm({ target: null });
            }}
          >
            <Plus />
            Add target
          </Button>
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
            icon={Radio}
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
