import { useQuery } from "@tanstack/react-query";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { ErrorState } from "#app/components/error-state";
import { legalHoldsQueryOptions, useReleaseHolds } from "#app/features/settings/api/retention";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { formatDate } from "#app/lib/format";

/** "Held by Maya Chen · Nov 14, 2026 · “Case 2026-114”", with what is known. */
function holdSummary(hold: { heldBy: string | null; reason: string | null; legalHoldSince: Date | string | null }) {
  const parts = [hold.heldBy === null ? "Held" : `Held by ${hold.heldBy}`];
  if (hold.legalHoldSince) parts.push(formatDate(hold.legalHoldSince));
  if (hold.reason !== null) parts.push(`“${hold.reason}”`);
  return parts.join(" · ");
}

/** The videos under a legal hold of their own, with a way for owners to lift it (MKT-18). */
export function LegalHoldsSection({ orgId, isOwner }: { orgId: string; isOwner: boolean }) {
  const holds = useQuery(legalHoldsQueryOptions(orgId));
  const release = useReleaseHolds(orgId);

  return (
    <SettingsSection
      title="Videos on hold"
      description="These videos cannot be deleted for good, even from the trash, until an owner lifts the hold."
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
        <ul aria-label="Videos on hold" className="divide-y">
          {holds.data.map((video) => (
            <li key={video.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
              <div className="bg-media-placeholder aspect-video w-18 shrink-0 overflow-hidden rounded-md">
                {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt="" className="size-full object-cover" /> : null}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{video.title}</p>
                <p className="text-muted-foreground truncate text-sm">{holdSummary(video)}</p>
              </div>
              {video.deletedAt ? <Badge variant="secondary">In the trash</Badge> : null}
              {isOwner ? (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Lift the hold on ${video.title}`}
                  disabled={release.isPending}
                  onClick={() => {
                    release.mutate([video.id]);
                  }}
                >
                  Lift hold
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {isOwner ? null : <SectionHint>Only an owner can lift a hold.</SectionHint>}
    </SettingsSection>
  );
}
