import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { Column } from "#app/components/data-table";
import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { StatusBadge } from "#app/components/status-badge";
import { adminDomainsQueryOptions } from "#app/features/admin/api/admin-api";
import { VerifyButton } from "#app/features/admin/components/domains/verify-button";
import { AdminList } from "#app/features/admin/components/shared/admin-list";
import { useAdminPaging } from "#app/features/admin/hooks/use-admin-paging";

interface Domain {
  id: string;
  domain: string;
  verified: boolean;
  organization: { id: string; name: string };
}

function Verified({ verified }: { verified: boolean }) {
  return verified ? <span>Verified</span> : <StatusBadge status="Unverified">Not verified</StatusBadge>;
}

function verifyFor(entry: Domain) {
  if (entry.verified) return null;
  return <VerifyButton organizationId={entry.organization.id} domainId={entry.id} domain={entry.domain} />;
}

const COLUMNS: readonly Column<Domain>[] = [
  {
    key: "domain",
    header: "Domain",
    className: "whitespace-normal",
    cell: (entry) => <span className="text-foreground font-medium wrap-anywhere">{entry.domain}</span>,
  },
  {
    key: "organization",
    header: "Organization",
    className: "whitespace-normal",
    cell: (entry) => entry.organization.name,
  },
  { key: "status", header: "Status", className: "w-40", cell: (entry) => <Verified verified={entry.verified} /> },
  {
    key: "actions",
    header: <span className="sr-only">Actions</span>,
    className: "w-32 text-right",
    cell: verifyFor,
  },
];

/** Every email domain claimed on the server, with the unverified ones verifiable by hand. */
export function DomainsSection() {
  const paging = useAdminPaging();
  const domains = useQuery({
    ...adminDomainsQueryOptions({ search: paging.searched, offset: paging.offset }),
    placeholderData: keepPreviousData,
  });
  return (
    <AdminList
      one="domain"
      many="domains"
      paging={paging}
      total={domains.data?.total}
      error={domains.error}
      onRetry={() => {
        void domains.refetch();
      }}
      hint="The search looks at domain names."
      kept="Nothing was changed."
      none={{ title: "No email domains yet", description: "Owners and admins add them under Organization." }}
    >
      <DataTable
        label="Domains"
        columns={COLUMNS}
        rows={domains.data?.domains ?? []}
        rowKey={(entry) => entry.id}
        loading={domains.data ? undefined : 8}
        phone={(entry) => (
          <ListRow
            key={entry.id}
            title={entry.domain}
            description={`${entry.organization.name} · ${entry.verified ? "Verified" : "Not verified"}`}
            end={verifyFor(entry)}
          />
        )}
      />
    </AdminList>
  );
}
