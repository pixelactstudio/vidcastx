import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { SearchLg, SearchMd } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { FieldError } from "@vidcastx/ui/components/field";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@vidcastx/ui/components/input-group";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { SearchChoices } from "#app/features/search/api/search-queries";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { useAppForm } from "#app/components/form/use-app-form";
import { InvalidMark } from "#app/components/invalid-mark";
import { PageHeader } from "#app/components/page-header";
import { FilterMenu } from "#app/components/toolbar";
import { useActiveOrg } from "#app/features/organizations";
import { RESULT_MAX, RESULT_PAGE, searchQueryOptions } from "#app/features/search/api/search-queries";
import { SearchResultRow } from "#app/features/search/components/search-result-row";
import { SearchFormSchema } from "#app/features/search/validator/search-schema";
import { useIsPhone } from "#app/lib/use-media-query";

const MATCH_OPTIONS = [{ value: "text", label: "Exact words" }] as const;

const SCOPE_OPTIONS = [
  { value: "titles", label: "Titles & tags" },
  { value: "transcripts", label: "Transcripts" },
  { value: "chapters", label: "Chapters" },
] as const;

interface SearchPageProps extends SearchChoices {
  q: string | undefined;
}

/** Puts a query and the choices of where and how to look into the address. */
function useSearchNavigation() {
  const navigate = useNavigate();
  return (next: SearchPageProps) =>
    void navigate({
      to: "/search",
      search: {
        ...(next.q ? { q: next.q } : {}),
        ...(next.scope ? { in: next.scope } : {}),
        ...(next.match ? { match: next.match } : {}),
      },
    });
}

function SearchBox({ q, scope, match }: SearchPageProps) {
  const go = useSearchNavigation();
  const form = useAppForm({
    defaultValues: { q: q ?? "" },
    validators: { onSubmit: SearchFormSchema },
    onSubmit: ({ value }) => {
      go({ q: value.q.trim(), scope, match });
    },
  });

  return (
    <form
      role="search"
      className="flex max-w-190 items-start gap-2"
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
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <InputGroup className="pointer-coarse:h-11">
                <InputGroupAddon>
                  <SearchLg />
                </InputGroupAddon>
                <InputGroupInput
                  autoFocus
                  type="text"
                  enterKeyHint="search"
                  aria-label="Search your videos"
                  aria-invalid={invalid}
                  placeholder="What was said, or what it is called"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(event) => {
                    field.handleChange(event.target.value);
                  }}
                />
                {invalid ? (
                  <InputGroupAddon align="inline-end">
                    <InvalidMark />
                  </InputGroupAddon>
                ) : null}
              </InputGroup>
              {invalid ? <FieldError errors={field.state.meta.errors} /> : null}
            </div>
          );
        }}
      </form.Field>
      {/* A phone's keyboard has its own search key. */}
      <Button type="submit" className="max-md:hidden">
        Search
      </Button>
    </form>
  );
}

function ResultsSkeleton() {
  return (
    <div role="status" aria-label="Searching" className="flex max-w-190 flex-col gap-4">
      {Array.from({ length: 5 }, (_, index) => (
        <div key={index} className="flex gap-4">
          <Skeleton className="aspect-video w-32 shrink-0 rounded-md md:w-40" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-2.5 w-1/3" />
            <Skeleton className="h-2.5 w-1/6" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** What was matched, and the choices of how and where to look. */
function ResultsLine({ q, scope, match, matched, meaning }: SearchPageProps & { matched: string; meaning: boolean }) {
  const go = useSearchNavigation();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-muted-foreground text-sm">{matched}</p>
      <div className="flex flex-wrap items-center gap-1">
        {meaning ? (
          <FilterMenu
            label="How to match"
            anyLabel="Words and meaning"
            value={match}
            options={MATCH_OPTIONS}
            onValueChange={(next) => {
              go({ q, scope, match: next });
            }}
          />
        ) : null}
        <FilterMenu
          label="Where to look"
          anyLabel="Everywhere"
          value={scope}
          options={SCOPE_OPTIONS}
          onValueChange={(next) => {
            go({ q, match, scope: next });
          }}
        />
      </div>
    </div>
  );
}

function Results({ q, scope, match }: SearchChoices & { q: string }) {
  const { id: orgId } = useActiveOrg();
  const [limit, setLimit] = useState(RESULT_PAGE);
  const search = useQuery(searchQueryOptions(orgId, q, limit, { scope, match }));

  if (search.isPending) return <ResultsSkeleton />;
  if (search.isLoadingError) {
    return (
      <ErrorState
        title="The search did not work"
        description="The server did not answer. Try again in a moment."
        error={search.error}
        onRetry={() => {
          void search.refetch();
        }}
      />
    );
  }
  const { results, mode } = search.data;
  return (
    // The results keep to a reading width; the box that says there are none takes the page's.
    <section className="-mt-3 flex flex-col gap-2" aria-label="Results">
      <div className="max-w-190">
        <ResultsLine
          q={q}
          scope={scope}
          match={match}
          matched={mode === "hybrid" ? "Matched by words and meaning" : "Matching titles, descriptions and transcripts"}
          // Asked for meaning and answered with words: this server cannot match meaning, so there is nothing to choose.
          meaning={mode === "hybrid" || match !== undefined}
        />
      </div>
      {results.length === 0 ? (
        <EmptyState
          icon={SearchMd}
          title={`No matches for “${q}”`}
          description="Titles and descriptions can be found right away. What is said can be found once the transcript is ready."
        />
      ) : (
        <ul aria-label="Matches" className="flex max-w-190 flex-col gap-1">
          {results.map((hit, index) => (
            // Two matches of a video can share a second (words and a chapter); the order is the API's and stable.
            <SearchResultRow key={`${hit.videoId}:${String(index)}`} hit={hit} query={q} />
          ))}
        </ul>
      )}
      {/* A full page may not be every match; the API returns at most RESULT_MAX. */}
      {results.length === limit && limit < RESULT_MAX ? (
        <Button
          variant="outline"
          className="mt-2 w-fit self-center"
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

export function SearchPage({ q, scope, match }: SearchPageProps) {
  const phone = useIsPhone();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Search"
        description={phone ? undefined : "Find the moment in a video where something was said."}
      />
      <SearchBox key={`box:${q ?? ""}`} q={q} scope={scope} match={match} />
      {q ? (
        // A new query starts again from the first page, and from a skeleton rather than the last results.
        <Results key={q} q={q} scope={scope} match={match} />
      ) : phone ? (
        <p className="text-muted-foreground -mt-4 text-sm">
          Type a topic or a phrase. Each result opens the video at the second it is said.
        </p>
      ) : (
        <EmptyState
          icon={SearchLg}
          title="Search across your library"
          description="Type a topic or a phrase. Each result opens the video at the second it is said."
        />
      )}
    </div>
  );
}
