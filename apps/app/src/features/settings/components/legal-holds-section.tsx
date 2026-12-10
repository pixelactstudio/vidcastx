import { useQuery } from "@tanstack/react-query";
import { LockOpen } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { legalHoldsQueryOptions, useReleaseHolds } from "#app/features/settings/api/retention";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { formatDate } from "#app/lib/format";

/** The videos under a legal hold of their own, with a way for owners to lift it (MKT-18). */
export function LegalHoldsSection({ orgId, isOwner }: { orgId: string; isOwner: boolean }) {
  const holds = useQuery(legalHoldsQueryOptions(orgId));
  const release = useReleaseHolds(orgId);

  return (
    <SettingsSection
      title="Videos on hold"
      description="These videos cannot be deleted for good, even from the trash, until an owner lifts the hold."
      footer={
        <SectionHint>
          {isOwner
            ? "Lifting a hold is final for the trash: expired videos go at the next purge."
            : "Only an owner can lift a hold."}
        </SectionHint>
      }
    >
      {holds.isPending ? <Skeleton className="h-12 w-full" /> : null}
      {holds.isError ? (
        <ErrorState
          title="Could not load the held videos"
          error={holds.error}
          onRetry={() => {
            void holds.refetch();
          }}
        />
      ) : null}
      {holds.data?.length === 0 ? <p className="text-muted-foreground text-sm">No video is on hold.</p> : null}
      {holds.data && holds.data.length > 0 ? (
        <ul aria-label="Videos on hold" className="divide-y rounded-md border">
          {holds.data.map((video) => (
            <li key={video.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-medium">
                  <span className="truncate">{video.title}</span>
                  {video.deletedAt ? <Badge variant="outline">In the trash</Badge> : null}
                </p>
                <p className="text-muted-foreground text-xs">
                  {video.legalHoldSince ? `On hold since ${formatDate(video.legalHoldSince)}` : "On hold"}
                </p>
              </div>
              {isOwner ? (
                <Button
                  variant="outline"
                  size="sm"
                  aria-label={`Lift the hold on ${video.title}`}
                  disabled={release.isPending}
                  onClick={() => {
                    release.mutate([video.id]);
                  }}
                >
                  <LockOpen />
                  Lift
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </SettingsSection>
  );
}
