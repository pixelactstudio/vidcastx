import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";

import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { aiSettingsQueryOptions } from "#app/features/settings/api/ai-settings";
import { AiReadView } from "#app/features/settings/components/ai/ai-read-view";
import { LimitsSection } from "#app/features/settings/components/ai/limits-section";
import { MonthSection } from "#app/features/settings/components/ai/month-section";
import { QuestionSection } from "#app/features/settings/components/ai/question-section";
import { ServerSection } from "#app/features/settings/components/ai/server-section";
import { TagsSection } from "#app/features/settings/components/ai/tags-section";
import { RowsSkeleton } from "#app/features/settings/components/shared/rows-skeleton";
import { SaveScope } from "#app/features/settings/components/shared/save-scope";

/** The organization's AI: what it cost this month, its limits, how it writes and what it is asked. */
export function AiSettingsPage() {
  const { id: orgId } = useActiveOrg();
  const canEdit = useCanManage();
  const settings = useQuery(aiSettingsQueryOptions(orgId));

  return (
    <SaveScope>
      <PageHeader
        title="AI"
        description={
          <>
            What AI costs this month, its limits, and how it writes. Which parts run is set under{" "}
            <Link to="/settings/defaults" className="underline underline-offset-4">
              Defaults
            </Link>
            .
          </>
        }
      />
      {/* Without the settings the page has nothing to say, the month included. */}
      {settings.isLoadingError ? (
        <ErrorState
          title="The AI settings could not be loaded"
          error={settings.error}
          note="Nothing was changed."
          onRetry={() => {
            void settings.refetch();
          }}
        />
      ) : (
        <MonthSection canEdit={canEdit} />
      )}
      {settings.isPending ? <RowsSkeleton /> : null}
      {settings.data ? (
        <div className="flex flex-col">
          {canEdit ? (
            <>
              <LimitsSection settings={settings.data} />
              <TagsSection settings={settings.data} />
              <QuestionSection settings={settings.data} />
            </>
          ) : (
            <AiReadView settings={settings.data} />
          )}
          <ServerSection models={settings.data.models} />
        </div>
      ) : null}
    </SaveScope>
  );
}
