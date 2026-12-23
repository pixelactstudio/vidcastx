import { useQuery } from "@tanstack/react-query";

import type { SummaryRow } from "#app/features/settings/utils/defaults-summary";
import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { Fact, FactList } from "#app/components/facts";
import { SettingsSection } from "#app/components/settings-section";
import { useActiveOrg } from "#app/features/organizations";
import { watermarkQueryOptions } from "#app/features/settings/api/watermark";
import { LoadError } from "#app/features/settings/components/shared/load-error";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { DEFAULTS_SECTIONS, defaultsSection } from "#app/features/settings/constants/defaults-sections";
import { NO_FOLDER, useFolderName } from "#app/features/settings/hooks/use-folder-name";
import { defaultsSummary } from "#app/features/settings/utils/defaults-summary";
import { WATERMARK_POSITION_LABELS } from "#app/features/settings/validator/watermark-schema";

function Rows({ rows }: { rows: SummaryRow[] }) {
  return (
    <FactList labelWidth={208} lines className="max-md:[--fact-label:8rem]!">
      {rows.map((row) => (
        <Fact key={row.label} label={row.label}>
          {row.value}
        </Fact>
      ))}
    </FactList>
  );
}

function Watermark() {
  const { id: orgId } = useActiveOrg();
  const watermark = useQuery(watermarkQueryOptions(orgId));
  if (watermark.isPending) return <RowsSkeleton rows={1} />;
  if (watermark.isLoadingError) {
    return (
      <LoadError
        title="The watermark could not be loaded"
        error={watermark.error}
        onRetry={() => {
          void watermark.refetch();
        }}
      />
    );
  }
  const { text, position, opacity } = watermark.data;
  return (
    <Rows
      rows={
        text === null
          ? [{ label: "Text", value: "No watermark" }]
          : [
              { label: "Text", value: text },
              { label: "Position", value: WATERMARK_POSITION_LABELS[position] },
              { label: "Opacity", value: `${String(opacity)} %` },
            ]
      }
    />
  );
}

/** The defaults as text, for who may only read them. */
export function DefaultsReadView({ settings }: { settings: OrganizationSettings }) {
  const folder = useFolderName(settings.defaultFolderId);
  const summary = defaultsSummary(settings, folder ?? NO_FOLDER);
  const watermark = defaultsSection("watermark");
  return (
    <>
      {DEFAULTS_SECTIONS.map((section) =>
        section.id === "watermark" ? null : (
          <SettingsSection key={section.id} id={section.id} title={section.label}>
            <Rows rows={summary[section.id]} />
          </SettingsSection>
        ),
      )}
      <SettingsSection id={watermark.id} title={watermark.label}>
        <Watermark />
      </SettingsSection>
    </>
  );
}
