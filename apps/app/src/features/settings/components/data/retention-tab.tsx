import { useQuery } from "@tanstack/react-query";

import { retentionQueryOptions } from "#app/features/settings/api/retention";
import { HeldVideosSection } from "#app/features/settings/components/data/held-videos-section";
import { LegalHoldSection } from "#app/features/settings/components/data/legal-hold-section";
import { RetentionSection } from "#app/features/settings/components/data/retention-section";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { SaveScope } from "#app/features/settings/components/shared/save-scope";

export function RetentionTab({ orgId }: { orgId: string }) {
  const retention = useQuery(retentionQueryOptions(orgId));
  if (retention.isPending) return <RowsSkeleton />;
  if (retention.isLoadingError) {
    return (
      <LoadError
        title="The retention settings could not be loaded"
        error={retention.error}
        onRetry={() => {
          void retention.refetch();
        }}
      />
    );
  }
  return (
    <SaveScope>
      <div className="flex flex-col">
        <RetentionSection orgId={orgId} days={retention.data.videoRetentionDays} />
        <LegalHoldSection held={retention.data.legalHold} since={retention.data.legalHoldSince} />
        <HeldVideosSection />
      </div>
    </SaveScope>
  );
}
