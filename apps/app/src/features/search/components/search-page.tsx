import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { InfoCircle, SearchLg, SearchMd, Stars01, Type01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { FieldError } from "@vidcastx/ui/components/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";
import { SegmentedControl } from "@vidcastx/ui/sdk/segmented-control";

import type { SearchChoices } from "#app/features/search/api/search-queries";
import type { SearchScope } from "#app/features/search/validator/search-schema";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg } from "#app/features/organizations";
import { RESULT_MAX, RESULT_PAGE, searchQueryOptions } from "#app/features/search/api/search-queries";
import { SearchResultCard } from "#app/features/search/components/search-result-card";
import { groupByVideo } from "#app/features/search/utils/search-results";
import { SearchFormSchema } from "#app/features/search/validator/search-schema";

const MATCH_OPTIONS = [
  {
    value: "hybrid",
    label: (
      <>
        <Stars01 />
        Semantic
      </>
    ),
  },
  {
    value: "text",
    label: (
      <>
        <Type01 />
        Exact text
      </>
    ),
  },
] as const;

const SCOPE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "titles", label: "Titles & tags" },
  { value: "transcripts", label: "Transcripts" },
  { value: "chapters", label: "Chapters" },
] as const satisfies { value: SearchScope | "all"; label: string }[];

interface SearchPageProps extends SearchChoices {
  q: string | undefined;
}

function SearchBox({ q, scope, match }: SearchPageProps) {
  const navigate = useNavigate();
  const go = async (next: SearchPageProps) => {
    await navigate({
      to: "/search",
      search: {
        ...(next.q ? { q: next.q } : {}),
        ...(next.scope ? { in: next.scope } : {}),
        ...(next.match ? { match: next.match } : {}),
      },
    });
  };
  const form = useAppForm({
    defaultValues: { q: q ?? "" },
    validators: { onSubmit: SearchFormSchema },
    onSubmit: async ({ value }) => {
      await go({ q: value.q.trim(), scope, match });
    },
  });

  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        className="flex flex-wrap items-start gap-2"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void form.handleSubmit();
        }}
      >
        <form.Field name="q">
          {(field) => {
            const invalid = field.state.meta.isTouched && !field.state.meta.isValid;
            return (
              <div className="flex min-w-60 flex-1 flex-col gap-1.5">
                <InputGroup className="h-10">
                  <InputGroupAddon>
                    <SearchLg />
                  </InputGroupAddon>
                  <InputGroupInput
                    autoFocus
                    type="text"
                    aria-label="Search your videos"
                    aria-invalid={invalid}
                    placeholder="What was said, or what it is called"
                    value={field.state.value}
                    onBlur={field.handleBlur}
                    onChange={(event) => {
                      field.handleChange(event.target.value);
                    }}
                  />
                </InputGroup>
                {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
              </div>
            );
          }}
        </form.Field>
        <SegmentedControl
          aria-label="How to match"
          className="h-10 [&_[role=radio]]:h-8.5"
          value={match ?? "hybrid"}
          options={MATCH_OPTIONS}
          onValueChange={(next) => {
            void go({ q, scope, match: next === "text" ? "text" : undefined });
          }}
        />
        <Button type="submit" size="lg">
          Search
        </Button>
      </form>
      <SegmentedControl
        aria-label="Where to look"
        size="sm"
        className="self-start"
        value={scope ?? "all"}
        options={SCOPE_OPTIONS}
        onValueChange={(next) => {
          void go({ q, match, scope: next === "all" ? undefined : next });
        }}
      />
    </div>
  );
}

function ResultsSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex gap-4 rounded-xl border p-4">
          <Skeleton className="aspect-video w-56 shrink-0 rounded-md" />
          <div className="flex flex-1 flex-col gap-3">
            <Skeleton className="h-5 w-1/2" />
            <Skeleton className="h-10 w-full rounded-md" />
          </div>
        </div>
      ))}
    </div>
  );
}

function countOf(count: number, noun: string): string {
  return `${String(count)} ${noun}${count === 1 ? "" : "s"}`;
}

function Results({ q, scope, match }: SearchChoices & { q: string }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(RESULT_PAGE);
  const search = useQuery(searchQueryOptions(orgId, q, limit, { scope, match }));

  if (search.isPending) return <ResultsSkeleton />;
  if (search.isError) {
    return (
      <ErrorState
        title="Search failed"
        error={search.error}
        onRetry={() => {
          void search.refetch();
        }}
      />
    );
  }
  if (search.data.results.length === 0) {
    return (
      <EmptyState
        icon={SearchMd}
        title="No matches"
        description={`Nothing in your library matches "${q}". Titles and descriptions are searchable right away, what is said once the transcript is ready.`}
      />
    );
  }
  const videos = groupByVideo(search.data.results);
  const moments = videos.reduce((sum, video) => sum + video.moments.length, 0);
  return (
    <section className="flex flex-col gap-4" aria-label="Results">
      <p className="text-muted-foreground text-sm tabular-nums">
        {countOf(videos.length, "video")}
        {moments > 0 ? ` · ${countOf(moments, "moment")}` : null}
      </p>
      {videos.map((video) => (
        <SearchResultCard key={video.videoId} result={video} query={q} />
      ))}
      {/* A full page may not be every match; the API returns at most RESULT_MAX. */}
      {search.data.results.length === limit && limit < RESULT_MAX ? (
        <Button
          variant="outline"
          className="self-center"
          disabled={search.isFetching}
          onClick={() => {
            setLimit(RESULT_MAX);
          }}
        >
          {search.isFetching ? <Spinner /> : null}
          Show more results
        </Button>
      ) : null}
      <p className="text-muted-foreground flex items-start gap-2 text-sm">
        <InfoCircle aria-hidden className="text-quaternary mt-0.5 size-4 shrink-0" />
        {search.data.mode === "hybrid"
          ? "Semantic search uses transcript embeddings from your configured provider."
          : match === "text"
            ? "Only passages containing these words are shown."
            : "Matched as exact text: semantic search needs an embeddings provider and a transcript."}
      </p>
    </section>
  );
}

export function SearchPage({ q, scope, match }: SearchPageProps) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Search" />
      <SearchBox key={q ?? ""} q={q} scope={scope} match={match} />
      {q ? (
        // A new query starts again from the first page, and from a skeleton rather than the last results.
        <Results key={q} q={q} scope={scope} match={match} />
      ) : (
        <EmptyState
          icon={SearchLg}
          title="Search across your library"
          description="Type a topic or a phrase. Each result jumps to the second it appears."
        />
      )}
    </div>
  );
}
