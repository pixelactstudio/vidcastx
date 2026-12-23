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
  // Offered when the report did not load too: the export is its own request.
  const exportable = report.isError || (report.data?.total ?? 0) > 0;
  const exportButton = exportable ? (
    <Button
      variant="outline"
      className="pointer-coarse:h-11"
      disabled={exportCsv.isPending}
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
        <div role="status" aria-label="Loading the report" className="flex flex-col gap-6">
          <Skeleton className="h-52 rounded-xl" />
          <Skeleton className="h-60 rounded-xl" />
        </div>
      ) : report.isError ? (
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
