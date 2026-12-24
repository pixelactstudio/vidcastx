import { useQuery } from "@tanstack/react-query";

import type { OrganizationSettings } from "#app/features/settings/utils/organization-defaults";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { organizationSettingsQueryOptions, useActiveOrg, useCanManage } from "#app/features/organizations";
import { AiSection } from "#app/features/settings/components/defaults/ai-section";
import { BrandingSection } from "#app/features/settings/components/defaults/branding-section";
import { DefaultsReadView } from "#app/features/settings/components/defaults/defaults-read-view";
import { DefaultsSkeleton } from "#app/features/settings/components/defaults/defaults-skeleton";
import { LiveSection } from "#app/features/settings/components/defaults/live-section";
import { MediaSection } from "#app/features/settings/components/defaults/media-section";
import { NewVideosSection } from "#app/features/settings/components/defaults/new-videos-section";
import { RestrictionsSection } from "#app/features/settings/components/defaults/restrictions-section";
import { RetentionTokensSection } from "#app/features/settings/components/defaults/retention-tokens-section";
import { SectionAside, SectionMenu } from "#app/features/settings/components/defaults/section-nav";
import { ViewerPagesSection } from "#app/features/settings/components/defaults/viewer-pages-section";
import { WatermarkSection } from "#app/features/settings/components/defaults/watermark-section";
import { SaveScope } from "#app/features/settings/components/shared/save-scope";

function DefaultsForms({ settings }: { settings: OrganizationSettings }) {
  return (
    <>
      <NewVideosSection settings={settings} />
      <MediaSection settings={settings} />
      <AiSection settings={settings} />
      <RetentionTokensSection settings={settings} />
      <LiveSection settings={settings} />
      <BrandingSection settings={settings} />
      <ViewerPagesSection settings={settings} />
      <RestrictionsSection settings={settings} />
      <WatermarkSection />
    </>
  );
}

/** The organization's defaults for what it creates, its AI, viewer pages, trash, tokens and branding. */
export function OrganizationDefaultsPage() {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanManage();
  const settings = useQuery(organizationSettingsQueryOptions(orgId));

  return (
    <SaveScope listSections>
      <PageHeader
        title="Defaults"
        description={
          canEdit
            ? "What every new video and live stream starts with. Existing videos stay as they are."
            : "What every new video and live stream starts with. Only owners and admins can change this."
        }
      />
      {settings.data ? <SectionMenu /> : null}
      {settings.isPending ? <DefaultsSkeleton /> : null}
      {settings.isLoadingError ? (
        <ErrorState
          title="The settings could not be loaded"
          error={settings.error}
          note="Nothing was changed."
          onRetry={() => {
            void settings.refetch();
          }}
        />
      ) : null}
      {settings.data ? (
        <div className="flex gap-8">
          <div className="flex max-w-226 min-w-0 flex-1 flex-col">
            {canEdit ? <DefaultsForms settings={settings.data} /> : <DefaultsReadView settings={settings.data} />}
          </div>
          <SectionAside />
        </div>
      ) : null}
    </SaveScope>
  );
}
