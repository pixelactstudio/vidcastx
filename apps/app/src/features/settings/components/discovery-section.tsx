import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileDownload02, Lock01, SearchLg } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { DiscoveryMatch } from "#app/features/settings/api/retention";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { discoveryQueryOptions, useExportMatches, usePlaceHolds } from "#app/features/settings/api/retention";
import { HoldReasonDialog } from "#app/features/settings/components/hold-reason-dialog";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { DiscoverySchema } from "#app/features/settings/validator/data-settings-schema";
import { formatDate } from "#app/lib/format";

function where(match: DiscoveryMatch): string {
  if (match.inMetadata && match.inTranscript) return "Title and transcript";
  return match.inTranscript ? "Transcript" : "Title or description";
}

function MatchRow({ match, onHold }: { match: DiscoveryMatch; onHold: () => void }) {
  return (
    <li className="flex items-center justify-between gap-3 px-3 py-2">
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{match.title}</span>
          {match.deletedAt ? <Badge variant="outline">In the trash</Badge> : null}
          {match.held ? <Badge variant="secondary">On hold</Badge> : null}
        </p>
        <p className="text-muted-foreground text-sm">
          {where(match)} · uploaded {formatDate(match.createdAt)}
        </p>
      </div>
      {match.held ? null : (
        <Button variant="outline" size="sm" aria-label={`Hold ${match.title}`} onClick={onHold}>
          <Lock01 />
          Hold
        </Button>
      )}
    </li>
  );
}

function Results({ orgId, query }: { orgId: string; query: string }) {
  const results = useQuery(discoveryQueryOptions(orgId, query));
  const hold = usePlaceHolds(orgId);
  /** What the reason dialog is open for: one match, or all of them. */
  const [holding, setHolding] = useState<DiscoveryMatch | "all" | null>(null);
  const exportAll = useExportMatches(orgId);

  if (results.isPending) return <Skeleton className="h-24 w-full" />;
  if (results.isError) {
    return (
      <ErrorState
        title="Could not search"
        error={results.error}
        onRetry={() => {
          void results.refetch();
        }}
      />
    );
  }
  const { data: matches, more } = results.data;
  if (matches.length === 0) return <p className="text-muted-foreground text-sm">No video matches “{query}”.</p>;
  const count = `${String(matches.length)}${more ? "+" : ""} ${matches.length === 1 ? "video" : "videos"}`;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">
          {count} match “{query}”.
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setHolding("all");
            }}
          >
            <Lock01 />
            Hold all
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={exportAll.isPending}
            onClick={() => {
              exportAll.mutate(query);
            }}
          >
            <FileDownload02 />
            Export all
          </Button>
        </div>
      </div>
      <ul aria-label="Matches" className="divide-y rounded-md border">
        {matches.map((match) => (
          <MatchRow
            key={match.id}
            match={match}
            onHold={() => {
              setHolding(match);
            }}
          />
        ))}
      </ul>
      <HoldReasonDialog
        open={holding !== null}
        onOpenChange={(open) => {
          if (!open) setHolding(null);
        }}
        target={holding === null || holding === "all" ? `Every match of “${query}”` : holding.title}
        onPlace={(reason) =>
          hold.mutateAsync(
            holding === null || holding === "all" ? { query, reason } : { videoIds: [holding.id], reason },
          )
        }
      />
    </div>
  );
}

/** Find every video that mentions something, trash included, to hold or export them (MKT-18). */
export function DiscoverySection({ orgId }: { orgId: string }) {
  const [query, setQuery] = useState("");
  const form = useAppForm({
    defaultValues: { query: "" },
    validators: { onSubmit: DiscoverySchema },
    onSubmit: ({ value }) => {
      setQuery(value.query.trim());
    },
  });

  return (
    <div id="discovery">
      <SettingsSection
        title="Discovery"
        description="Find every video that mentions a person or topic, for a legal or privacy request. Hold what you find so it cannot be deleted, or export it."
        onSubmit={() => {
          void form.handleSubmit();
        }}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <form.AppField name="query">
              {(field) => <field.TextField label="Words or names" placeholder={'merger, "project falcon"'} />}
            </form.AppField>
          </div>
          <form.AppForm>
            <form.SubmitButton pendingLabel="Searching...">
              <SearchLg />
              Find videos
            </form.SubmitButton>
          </form.AppForm>
        </div>
        <SectionHint>
          {
            'Searches every title, description and transcript, the trash included. Words as in a web search: "exact phrase", -leave-out, or.'
          }
        </SectionHint>
        {query === "" ? null : <Results orgId={orgId} query={query} />}
      </SettingsSection>
    </div>
  );
}
