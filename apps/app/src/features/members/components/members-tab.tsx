import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Pagination } from "@vidcastx/ui/components/pagination";

import type { MemberRow } from "#app/features/members/api/member-queries";
import type { MemberActions } from "#app/features/members/components/members-list";
import type { MembersSearch } from "#app/features/members/validator/member-schema";
import type { OrgRole } from "#app/lib/permissions";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { FilterMenu, SearchInput, Toolbar } from "#app/components/toolbar";
import { memberListQueryOptions } from "#app/features/members/api/member-queries";
import { MembersList } from "#app/features/members/components/members-list";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { ORG_ROLES } from "#app/lib/permissions";
import { useDebouncedValue } from "#app/lib/use-debounced-value";
import { useExistingPage } from "#app/lib/use-existing-page";

const PAGE_SIZES = [20, 50, 100] as const;
const SEARCH_DEBOUNCE_MS = 300;

// The highest role first, as the list itself is ordered.
const ROLE_OPTIONS = ORG_ROLES.toReversed().map((role) => ({ value: role, label: ROLE_LABELS[role] }));

interface MembersTabProps {
  search: MembersSearch;
  onSearchChange: (next: MembersSearch) => void;
  viewer: { userId: string; role: OrgRole; canManage: boolean };
  actions: MemberActions;
}

/** Everyone in the organization, searched, filtered, sorted and paged by the server. */
export function MembersTab({ search, onSearchChange, viewer, actions }: MembersTabProps) {
  const { id: orgId } = useActiveOrg();
  const typed = useDebouncedValue(search.q?.trim() ?? "", SEARCH_DEBOUNCE_MS);
  const page = search.page ?? 1;
  const size = search.size ?? 20;
  const list = useQuery({
    ...memberListQueryOptions(orgId, {
      page,
      limit: size,
      q: typed === "" ? undefined : typed,
      role: search.role,
      sort: search.sort,
    }),
    placeholderData: keepPreviousData,
  });
  useExistingPage({
    page,
    size,
    total: list.isPlaceholderData ? undefined : list.data?.total,
    onPageChange: (last) => {
      onSearchChange({ ...search, page: last === 1 ? undefined : last });
    },
  });
  // Any change to what is listed starts again at the first page.
  const narrow = (next: Partial<MembersSearch>) => {
    onSearchChange({ ...search, ...next, page: undefined });
  };
  const members: readonly MemberRow[] = list.data?.members ?? [];
  const total = list.data?.total ?? 0;
  const narrowed = Boolean(search.q ?? search.role);

  return (
    <div className="flex flex-col gap-6">
      <Toolbar>
        <SearchInput
          label="Search by name or email"
          placeholder="Search by name or email"
          value={search.q ?? ""}
          onValueChange={(q) => {
            narrow({ q: q === "" ? undefined : q });
          }}
          className="max-md:w-auto max-md:flex-1"
        />
        <FilterMenu
          label="Role"
          prefix="Role"
          phoneIcon
          anyLabel="All roles"
          value={search.role}
          options={ROLE_OPTIONS}
          onValueChange={(role) => {
            narrow({ role });
          }}
        />
      </Toolbar>
      {list.isLoadingError ? (
        <ErrorState
          title="The members could not be loaded"
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.data && total === 0 && narrowed ? (
        <EmptyState
          icon={SearchLg}
          title={search.q ? "Nobody has that name or email" : "Nobody has that role"}
          description="Look at the spelling, or in the open invitations."
        >
          <Button
            variant="outline"
            onClick={() => {
              narrow({ q: undefined, role: undefined });
            }}
          >
            Clear search
          </Button>
        </EmptyState>
      ) : (
        <MembersList
          members={members}
          sort={search.sort ?? "role"}
          onSortChange={(sort) => {
            narrow({ sort });
          }}
          viewer={viewer}
          actions={actions}
          loading={list.isPending}
        />
      )}
      {narrowed && list.data && total > 0 && total <= PAGE_SIZES[0] ? (
        <p className="text-muted-foreground text-sm">
          {total.toLocaleString("en-US")} of {list.data.organizationTotal.toLocaleString("en-US")} people
        </p>
      ) : null}
      {total > PAGE_SIZES[0] ? (
        <Pagination
          summary={`${String((page - 1) * size + 1)}–${String((page - 1) * size + members.length)} of ${total.toLocaleString("en-US")} people`}
          pageSize={{
            value: size,
            options: PAGE_SIZES,
            onChange: (next) => {
              narrow({ size: next === 50 || next === 100 ? next : undefined });
            },
          }}
          onPrevious={
            page > 1
              ? () => {
                  onSearchChange({ ...search, page: page === 2 ? undefined : page - 1 });
                }
              : undefined
          }
          onNext={
            page * size < total
              ? () => {
                  onSearchChange({ ...search, page: page + 1 });
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
