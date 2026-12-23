import { useQuery } from "@tanstack/react-query";
import { Lock01 } from "@untitledui/icons";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { DataTab } from "#app/features/settings/constants/data-tabs";
import { EmptyState } from "#app/components/empty-state";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { organizationExportsQueryOptions } from "#app/features/settings/api/data-exports";
import { DiscoveryTab } from "#app/features/settings/components/data/discovery-tab";
import { ExportButton } from "#app/features/settings/components/data/export-button";
import { ExportsTab } from "#app/features/settings/components/data/exports-tab";
import { RetentionTab } from "#app/features/settings/components/data/retention-tab";
import { DATA_TABS } from "#app/features/settings/constants/data-tabs";

const LABELS: Record<DataTab, string> = {
  exports: "Exports",
  retention: "Retention and holds",
  discovery: "Discovery",
};

const DESCRIPTION = (
  <>
    <span className="max-md:hidden">
      Take a copy of everything, decide how long videos stay, and hold what must not be deleted.
    </span>
    <span className="md:hidden">Copies, retention and holds.</span>
  </>
);

/** The header's button: on the Exports tab, once there is a list to add to. */
function HeaderExport({ orgId }: { orgId: string }) {
  const exports = useQuery(organizationExportsQueryOptions(orgId));
  return exports.data?.length === 0 ? null : <ExportButton orgId={orgId} />;
}

interface DataSettingsPageProps {
  tab: DataTab;
  onTabChange: (tab: DataTab) => void;
}

/** The organization's data: exports (DATA-08), retention, legal holds and discovery (MKT-18). */
export function DataSettingsPage({ tab, onTabChange }: DataSettingsPageProps) {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();

  if (!canManage) {
    return (
      <>
        <PageHeader tight title="Data" description={DESCRIPTION} />
        {/* The empty state grows to fill a flex column; here it keeps its own height. */}
        <div>
          <EmptyState
            icon={Lock01}
            title="Owners and admins only"
            description="Ask an owner or admin if you need an export or want a video to be held."
          />
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        tight
        title="Data"
        description={DESCRIPTION}
        actions={tab === "exports" ? <HeaderExport orgId={orgId} /> : undefined}
      />
      <Tabs
        value={tab}
        onValueChange={(next: unknown) => {
          const picked = DATA_TABS.find((entry) => entry === next);
          if (picked) onTabChange(picked);
        }}
      >
        <TabsList aria-label="Data">
          {DATA_TABS.map((entry) => (
            <TabsTrigger key={entry} value={entry}>
              {LABELS[entry]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="exports">
          <ExportsTab orgId={orgId} />
        </TabsContent>
        <TabsContent value="retention">
          <RetentionTab orgId={orgId} />
        </TabsContent>
        <TabsContent value="discovery">
          <DiscoveryTab orgId={orgId} />
        </TabsContent>
      </Tabs>
    </>
  );
}
