import { useQuery } from "@tanstack/react-query";

import { PageHeader } from "#app/components/page-header";
import { adminStatsQueryOptions } from "#app/features/admin/api/admin-api";
import { AccountsSection } from "#app/features/admin/components/accounts/accounts-section";
import { DomainsSection } from "#app/features/admin/components/domains/domains-section";
import { OrganizationsSection } from "#app/features/admin/components/organizations/organizations-section";
import { formatBytes } from "#app/lib/format";

const SECTIONS = {
  accounts: { title: "Accounts", about: "Every account on this server.", Content: AccountsSection },
  organizations: {
    title: "Organizations",
    about: "Every organization on this server.",
    Content: OrganizationsSection,
  },
  domains: { title: "Domains", about: "Every email domain claimed on this server.", Content: DomainsSection },
} as const;

/** The instance administrator's area: every account and organization on this server (DATA-20). */
export function AdminPage({ section }: { section: keyof typeof SECTIONS }) {
  const { title, about, Content } = SECTIONS[section];
  const stats = useQuery(adminStatsQueryOptions());
  const count = section === "domains" ? undefined : stats.data?.[section];
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      <PageHeader
        title={title}
        description={
          <>
            <span className="max-md:hidden">{about} Only the addresses in INSTANCE_ADMIN_EMAILS see this.</span>
            <span className="md:hidden">
              {count === undefined ? about : `${count.toLocaleString("en-US")} on this server.`}
            </span>
          </>
        }
      />
      <Content key={section} />
      {stats.data ? (
        <p className="text-muted-foreground text-sm tabular-nums">
          {stats.data.videos.toLocaleString("en-US")} videos and {formatBytes(stats.data.storageBytes)} stored on this
          server.
        </p>
      ) : null}
    </div>
  );
}
