import type { ReactNode } from "react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle, Download01, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";

import type { AccessibilityReport } from "#app/features/accessibility/api/accessibility-queries";
import { AccessibilityIcon } from "#app/components/accessibility-icon";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { Section } from "#app/components/section";
import {
  accessibilityReportQueryOptions,
  useExportAccessibility,
} from "#app/features/accessibility/api/accessibility-queries";
import { AccessibilitySummary } from "#app/features/accessibility/components/accessibility-summary";
import { AccessibilityTasks } from "#app/features/accessibility/components/accessibility-tasks";
import { NotYetAccessible } from "#app/features/accessibility/components/accessibility-videos";
import { UploadDialog } from "#app/features/library";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";

function NoReadyVideos() {
  const canEdit = useCanEdit();
  const [uploading, setUploading] = useState(false);
  return (
    <>
      <EmptyState
        icon={AccessibilityIcon}
        title="No ready videos yet"
        description="As soon as a video is ready, this page shows what it needs to be accessible."
      >
        {canEdit ? (
          <Button
            onClick={() => {
              setUploading(true);
            }}
          >
            <Upload01 />
            Upload video
          </Button>
        ) : null}
      </EmptyState>
      <UploadDialog open={uploading} onOpenChange={setUploading} folderId={null} initialSource="file" />
    </>
  );
}

/** The loaded page's places in grey: the summary, what is missing and the videos. */
function ReportSkeleton() {
  return (
    <div role="status" aria-label="Loading the report" className="flex flex-col gap-6">
      <div className="border-border flex flex-col gap-4 rounded-xl border p-4 md:p-6">
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-2 w-full" />
        <Skeleton className="h-4 w-1/2" />
        <div className="grid gap-4 pt-4 xl:grid-cols-3 xl:gap-8">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
        </div>
      </div>
      <Section title="What is missing" description="A video can be in more than one group.">
        <div className="border-border flex flex-col border-t">
          {[0, 1, 2].map((row) => (
            <div key={row} className="border-border flex items-center gap-3 border-b py-4">
              <Skeleton className="size-5 shrink-0" />
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-3 w-1/4" />
                <Skeleton className="h-3 w-1/3" />
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Section title="Not yet accessible" description="Most viewed first.">
        <div className="border-border flex flex-col border-t">
          {[0, 1, 2, 3].map((row) => (
            <div key={row} className="border-border flex h-14 items-center gap-3 border-b">
              <Skeleton className="h-9 w-16 shrink-0" />
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="ml-auto h-3 w-16" />
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}

function Report({ report, exportButton }: { report: AccessibilityReport; exportButton: ReactNode }) {
  if (report.total === 0) return <NoReadyVideos />;
  const open = report.total - report.complete;
  return (
    <>
      <AccessibilitySummary report={report} />
      {open === 0 ? (
        <EmptyState
          icon={CheckCircle}
          title="Nothing is missing"
          description="New videos appear here until somebody has reviewed their captions and stated their audio description."
        />
      ) : (
        <>
          <AccessibilityTasks report={report} />
          <NotYetAccessible count={open} />
        </>
      )}
      <div className="flex flex-col md:hidden">{exportButton}</div>
    </>
  );
}

/** The organization's accessibility report and its CSV export (MKT-11). */
export function AccessibilityPage() {
  const { id: orgId } = useActiveOrg();
  const report = useQuery(accessibilityReportQueryOptions(orgId));
  const exportCsv = useExportAccessibility();
  // There while the report loads (greyed) and when it did not load: the export is its own request.
  const exportable = !report.data || report.data.total > 0;
  const exportButton = exportable ? (
    <Button
      variant="outline"
      className="pointer-coarse:h-11"
      disabled={exportCsv.isPending || report.isPending}
      onClick={() => {
        exportCsv.mutate();
      }}
    >
      <Download01 />
      Export CSV
    </Button>
  ) : null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Accessibility"
        description={
          <span className="max-md:hidden">
            Captions, transcripts and audio description across the organization's ready videos.
          </span>
        }
        actions={exportButton}
        actionsFromMd
      />
      {report.isPending ? (
        <ReportSkeleton />
      ) : report.isLoadingError ? (
        <ErrorState
          title="Could not load the report"
          error={report.error}
          description="The server did not answer. Nothing about your videos has changed."
          onRetry={() => {
            void report.refetch();
          }}
        />
      ) : (
        <Report report={report.data} exportButton={exportButton} />
      )}
    </div>
  );
}
