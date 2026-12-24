import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ListRow } from "#app/components/list-row";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import { legalHoldsQueryOptions, useReleaseHolds } from "#app/features/settings/api/retention";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { formatDate } from "#app/lib/format";

/** "On hold since Nov 14, 2026 · Maya Chen · “Case 2026-114”", with what is known. */
function holdLine(hold: { heldBy: string | null; reason: string | null; legalHoldSince: Date | string | null }) {
  const parts = [hold.legalHoldSince ? `On hold since ${formatDate(hold.legalHoldSince)}` : "On hold"];
  if (hold.heldBy !== null) parts.push(hold.heldBy);
  if (hold.reason !== null) parts.push(`“${hold.reason}”`);
  return parts.join(" · ");
}

/** The videos held one by one, with a way for owners to lift each hold (MKT-18). */
export function HeldVideosSection() {
  const { id: orgId, role } = useActiveOrg();
  const holds = useQuery(legalHoldsQueryOptions(orgId));
  const release = useReleaseHolds(orgId);
  const [lifting, setLifting] = useState<{ id: string; title: string } | null>(null);
  const isOwner = role === "owner";

  return (
    <SettingsSection
      title="Videos on hold"
      description={`These cannot be deleted for good until ${isOwner ? "you lift" : "an owner lifts"} the hold.`}
    >
      {holds.isPending ? <RowsSkeleton /> : null}
      {holds.isLoadingError ? (
        <LoadError
          title="The videos on hold could not be loaded"
          error={holds.error}
          onRetry={() => {
            void holds.refetch();
          }}
        />
      ) : null}
      {holds.data?.length === 0 ? <p className="text-muted-foreground text-sm">No video is on hold.</p> : null}
      {holds.data && holds.data.length > 0 ? (
        <ul aria-label="Videos on hold" className="flex flex-col">
          {holds.data.map((video) => (
            <ListRow
              key={video.id}
              wrap
              title={video.title}
              badges={video.deletedAt ? <Badge variant="secondary">In the trash</Badge> : null}
              description={holdLine(video)}
              end={
                isOwner ? (
                  <Button
                    variant="outline"
                    size="xs"
                    aria-label={`Lift the hold on ${video.title}`}
                    onClick={() => {
                      setLifting({ id: video.id, title: video.title });
                    }}
                  >
                    Lift hold
                  </Button>
                ) : null
              }
            />
          ))}
        </ul>
      ) : null}
      <ConfirmDialog
        destructive
        open={lifting !== null}
        onOpenChange={(open) => {
          if (!open) setLifting(null);
        }}
        title={`Lift the hold on ${lifting?.title ?? ""}?`}
        description="From then on it can be deleted for good like any other video."
        confirmLabel="Lift hold"
        pending={release.isPending}
        onConfirm={() => {
          if (!lifting) return;
          release.mutate([lifting.id], {
            onSuccess: () => {
              setLifting(null);
            },
          });
        }}
      />
    </SettingsSection>
  );
}
