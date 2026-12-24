import type { ReactNode } from "react";
import { SearchLg } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Pagination } from "@vidcastx/ui/components/pagination";

import type { AdminPaging } from "#app/features/admin/hooks/use-admin-paging";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { SearchInput } from "#app/components/toolbar";
import { ADMIN_PAGE_SIZE } from "#app/features/admin/api/admin-api";
import { useExistingPage } from "#app/lib/use-existing-page";

interface AdminListProps {
  one: string;
  many: string;
  paging: AdminPaging;
  /** `undefined` while the list loads. */
  total: number | undefined;
  error: unknown;
  onRetry: () => void;
  /** What the search looks at. */
  hint: string;
  /** What a failed load has not harmed. */
  kept: string;
  /** Shown when there is none at all. */
  none: { title: string; description: string };
  children: ReactNode;
}

function Foot({ one, many, paging, total }: Pick<AdminListProps, "one" | "many" | "paging"> & { total: number }) {
  if (total <= ADMIN_PAGE_SIZE) {
    return (
      <p className="text-muted-foreground text-sm tabular-nums">
        {total.toLocaleString("en-US")} {total === 1 ? one : many}
      </p>
    );
  }
  const { offset, setOffset } = paging;
  const last = Math.min(offset + ADMIN_PAGE_SIZE, total);
  return (
    <Pagination
      summary={`${String(offset + 1)}–${String(last)} of ${total.toLocaleString("en-US")} ${many}`}
      onPrevious={
        offset === 0
          ? undefined
          : () => {
              setOffset(Math.max(0, offset - ADMIN_PAGE_SIZE));
            }
      }
      onNext={
        last >= total
          ? undefined
          : () => {
              setOffset(offset + ADMIN_PAGE_SIZE);
            }
      }
    />
  );
}

/** A searchable, paged list of the server's: the field, the rows or why there are none, and the count. */
export function AdminList(props: AdminListProps) {
  const { one, many, paging, total, error, onRetry, hint, kept, none, children } = props;
  // The last row of the last page can be deleted: step back to a page that exists.
  useExistingPage({
    page: paging.offset / ADMIN_PAGE_SIZE + 1,
    size: ADMIN_PAGE_SIZE,
    total,
    onPageChange: (page) => {
      paging.setOffset((page - 1) * ADMIN_PAGE_SIZE);
    },
  });

  function body() {
    if (total === undefined && error) {
      return <ErrorState title={`The ${many} could not be loaded`} error={error} note={kept} onRetry={onRetry} />;
    }
    if (total === 0) {
      return paging.searched.trim() === "" ? (
        <EmptyState icon={SearchLg} title={none.title} description={none.description} />
      ) : (
        <EmptyState icon={SearchLg} title={`No ${many} match “${paging.searched.trim()}”`} description={hint}>
          <Button
            variant="outline"
            onClick={() => {
              paging.setSearch("");
            }}
          >
            Clear search
          </Button>
        </EmptyState>
      );
    }
    return (
      <>
        {children}
        {total === undefined ? null : <Foot one={one} many={many} paging={paging} total={total} />}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        label={`Search ${many}`}
        placeholder={`Search ${many}`}
        value={paging.search}
        onValueChange={paging.setSearch}
      />
      {body()}
    </div>
  );
}
