import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Search as SearchIcon, SearchX } from "lucide-react";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
import { Spinner } from "#app/components/spinner";
import { useActiveOrg } from "#app/features/organizations";
import { RESULT_MAX, RESULT_PAGE, searchQueryOptions } from "#app/features/search/api/search-queries";
import { SearchResultCard } from "#app/features/search/components/search-result-card";
import { SearchFormSchema } from "#app/features/search/validator/search-schema";

function SearchBox({ initialQuery }: { initialQuery: string }) {
  const navigate = useNavigate();
  const form = useAppForm({
    defaultValues: { q: initialQuery },
    validators: { onSubmit: SearchFormSchema },
    onSubmit: async ({ value }) => {
      await navigate({ to: "/search", search: { q: value.q.trim() } });
    },
  });

  return (
    <form
      role="search"
      className="flex max-w-2xl items-start gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex-1">
        <form.AppField name="q">
          {(field) => (
            <field.TextField label="Search your videos" placeholder="What was said, or what it is called" autoFocus />
          )}
        </form.AppField>
      </div>
      <form.AppForm>
        <form.SubmitButton className="mt-6.5">
          <SearchIcon />
          Search
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}

function ResultsSkeleton() {
  return (
    <div className="flex max-w-3xl flex-col gap-3">
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="flex gap-3 p-2">
          <Skeleton className="aspect-video w-40 shrink-0" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function Results({ q }: { q: string }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(RESULT_PAGE);
  const search = useQuery(searchQueryOptions(orgId, q, limit));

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
        icon={SearchX}
        title="No matches"
        description={`Nothing in your library matches "${q}". Titles and descriptions are searchable right away, what is said once the transcript is ready.`}
      />
    );
  }
  return (
    <section className="flex max-w-3xl flex-col gap-1" aria-label="Results">
      <p className="text-muted-foreground mb-1 text-xs">
        {search.data.mode === "hybrid"
          ? "Matched by words and meaning"
          : "Matching titles, descriptions and transcripts"}
      </p>
      {search.data.results.map((hit, index) => (
        <SearchResultCard key={`${hit.videoId}-${String(hit.startSeconds)}-${String(index)}`} hit={hit} />
      ))}
      {/* A full page may not be every match; the API returns at most RESULT_MAX. */}
      {search.data.results.length === limit && limit < RESULT_MAX ? (
        <Button
          variant="outline"
          size="sm"
          className="mt-3 self-center"
          disabled={search.isFetching}
          onClick={() => {
            setLimit(RESULT_MAX);
          }}
        >
          {search.isFetching ? <Spinner /> : null}
          Show more results
        </Button>
      ) : null}
    </section>
  );
}

export function SearchPage({ q }: { q: string | undefined }) {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Search" description="Find the moment in a video where something was said." />
      <SearchBox key={q ?? ""} initialQuery={q ?? ""} />
      {q ? (
        // A new query starts again from the first page, and from a skeleton rather than the last results.
        <Results key={q} q={q} />
      ) : (
        <EmptyState
          icon={SearchIcon}
          title="Search across your library"
          description="Type a topic or a phrase. Each result jumps to the second it appears."
        />
      )}
    </div>
  );
}
