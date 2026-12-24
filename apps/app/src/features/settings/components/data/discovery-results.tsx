import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download01, Lock01, SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { HoldRequest } from "#app/features/settings/components/data/hold-dialog";
import { DataTable } from "#app/components/data-table";
import { EmptyState } from "#app/components/empty-state";
import { discoveryQueryOptions, useExportMatches, usePlaceHolds } from "#app/features/settings/api/retention";
import { DiscoveryMatches } from "#app/features/settings/components/data/discovery-matches";
import { HoldDialog } from "#app/features/settings/components/data/hold-dialog";
import { LoadError } from "#app/features/settings/components/shared/load-error";

const UNTIL_LIFTED = "Only an owner can lift a hold.";

export function DiscoveryResults({ orgId, query, onClear }: { orgId: string; query: string; onClear: () => void }) {
  const results = useQuery(discoveryQueryOptions(orgId, query));
  const hold = usePlaceHolds(orgId);
  const exportAll = useExportMatches(orgId);
  const [holding, setHolding] = useState<HoldRequest | null>(null);

  if (results.isLoadingError) {
    return (
      <LoadError
        title="The search did not work"
        error={results.error}
        onRetry={() => {
          void results.refetch();
        }}
      />
    );
  }
  if (!results.data) {
    return <DataTable label="Matches" columns={[]} rows={[]} rowKey={() => ""} loading={3} phone={() => null} />;
  }
  const { data: matches, more } = results.data;
  if (matches.length === 0) {
    return (
      <EmptyState
        icon={SearchLg}
        title={`No video mentions “${query}”`}
        description="Not in a title, a description or a transcript. Try another word."
      >
        <Button variant="outline" onClick={onClear}>
          Clear search
        </Button>
      </EmptyState>
    );
  }

  const free = matches.filter((match) => !match.held).length;
  const count = `${String(matches.length)}${more ? "+" : ""} ${matches.length === 1 ? "video matches" : "videos match"}`;

  function holdAll() {
    setHolding({
      title: more ? "Hold every match?" : `Hold ${String(free)} more ${free === 1 ? "video" : "videos"}?`,
      description: more
        ? `Every video that matches “${query}” is then on hold. ${UNTIL_LIFTED}`
        : `All ${String(matches.length)} videos that match “${query}” are then on hold. ${UNTIL_LIFTED}`,
      place: (reason) => hold.mutateAsync({ query, reason }),
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-foreground text-base font-semibold">
          {count} “{query}”
        </h2>
        <div className="flex gap-2 max-md:w-full max-md:*:flex-1">
          <Button variant="outline" disabled={free === 0 && !more} onClick={holdAll}>
            <Lock01 />
            Hold all
          </Button>
          <Button
            variant="outline"
            disabled={exportAll.isPending}
            onClick={() => {
              exportAll.mutate(query);
            }}
          >
            <Download01 />
            Export all
          </Button>
        </div>
      </div>
      <DiscoveryMatches
        matches={matches}
        onHold={(match) => {
          setHolding({
            title: `Hold ${match.title}?`,
            description: `It cannot be deleted for good until an owner lifts the hold.`,
            place: (reason) => hold.mutateAsync({ videoIds: [match.id], reason }),
          });
        }}
      />
      <HoldDialog
        request={holding}
        onClose={() => {
          setHolding(null);
        }}
      />
    </div>
  );
}
