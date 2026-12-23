import { Link } from "@tanstack/react-router";
import { ChevronRight } from "@untitledui/icons";

import { IconTile } from "#app/components/icon-tile";
import { ListRow } from "#app/components/list-row";
import { PageHeader } from "#app/components/page-header";
import { useCanEdit, useCanManage } from "#app/features/organizations";
import { useSettingsSummaries } from "#app/features/settings/hooks/use-settings-summaries";
import { settingsGroupsFor } from "#app/features/shell";

/** Every settings page a role can open, as one list: the phone's way into them. */
export function SettingsIndexPage() {
  const canManage = useCanManage();
  const canEdit = useCanEdit();
  const summaries = useSettingsSummaries();
  return (
    <div className="flex w-full max-w-140 flex-col gap-6">
      <PageHeader title="Settings" />
      {settingsGroupsFor({ canManage, canEdit }).map((group) => (
        <section key={group.label} aria-label={group.label ?? undefined} className="flex flex-col">
          <h2 className="text-muted-foreground text-sm font-medium">{group.label}</h2>
          <ul className="flex flex-col">
            {group.items.map((item) => (
              <ListRow
                key={item.label}
                wrap
                className="relative"
                lead={<IconTile icon={item.icon} small />}
                title={
                  <Link to={item.to} className="outline-none after:absolute after:inset-0 focus-visible:underline">
                    {item.label}
                  </Link>
                }
                description={summaries[item.to]}
                end={<ChevronRight aria-hidden className="text-icon size-5" />}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
