import { useQuery } from "@tanstack/react-query";
import { Film01, Upload01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { FileDropzone } from "@vidcastx/ui/sdk/file-dropzone";

import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { homeQueryOptions } from "#app/features/home/api/home-queries";
import { AttentionList, AttentionSkeleton } from "#app/features/home/components/attention-list";
import { GetStarted } from "#app/features/home/components/get-started";
import { RecentVideos } from "#app/features/home/components/recent-videos";
import {
  ApiLinksCard,
  InProgressCard,
  InProgressSkeleton,
  LiveNowCard,
  LiveRows,
} from "#app/features/home/components/side-cards";
import { firstName } from "#app/features/home/utils/checklist";
import { useUploadFiles } from "#app/features/library";
import { useActiveOrg, useCanEdit, useCanManage } from "#app/features/organizations";
import { useCreateActions } from "#app/features/shell";
import { ACCEPT_ATTRIBUTE } from "#app/features/uploads";
import { videoCountQueryOptions } from "#app/features/videos";

/** Before the first video: a place to drop one, the way to the rest of the setup, and the API. */
function FirstDay() {
  const canManage = useCanManage();
  const actions = useCreateActions();
  const upload = useUploadFiles({ folderId: null, folderName: null, visibility: "private" });
  return (
    <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:items-start xl:gap-6">
      <div className="flex min-w-0 flex-col gap-8">
        {/* A phone has its two buttons instead. */}
        <div className="max-md:hidden">
          <FileDropzone
            multiple
            accept={ACCEPT_ATTRIBUTE}
            title="or drop videos here"
            description="MP4, MOV, WebM, MKV and more, up to 50 GB each."
            buttonLabel="Choose files"
            className="h-57.5"
            onFiles={upload}
            onReject={(rejected) => {
              upload(rejected.map(({ file }) => file));
            }}
          />
        </div>
        <div className="flex flex-col gap-2 md:hidden">
          <Button
            className="h-11 text-base"
            onClick={() => {
              actions.upload("file");
            }}
          >
            <Upload01 />
            Upload your first video
          </Button>
          <Button
            variant="outline"
            className="h-11 text-base"
            onClick={() => {
              actions.upload("url");
            }}
          >
            Import from URL
          </Button>
        </div>
        <GetStarted />
      </div>
      {canManage ? <ApiLinksCard /> : null}
    </div>
  );
}

/** A viewer's home: what is live, and what is new to watch. */
function ViewerHome({ total }: { total: number | undefined }) {
  const { id: orgId } = useActiveOrg();
  const home = useQuery(homeQueryOptions(orgId));
  const live = home.data?.liveNow?.items ?? [];

  if (total === 0 && live.length === 0) {
    return (
      <EmptyState
        icon={Film01}
        title="There is nothing to watch yet"
        description="Videos show up here as soon as someone adds one."
      />
    );
  }
  return (
    <div className="flex flex-col gap-8">
      {live.length > 0 ? <LiveRows streams={live} /> : null}
      {/* No count in the link: the viewer's home is for watching, not for managing. */}
      <RecentVideos title="New videos" shown={8} columns={4} />
    </div>
  );
}

/** The day's page for people who add videos: what waits for them, what is new, what is running. */
function EditorHome({ total }: { total: number | undefined }) {
  const { id: orgId } = useActiveOrg();
  // The API refuses members the developer pages.
  const canManage = useCanManage();
  const home = useQuery(homeQueryOptions(orgId));
  const attention = home.data?.attention;
  const inProgress = home.data?.inProgress;
  const live = home.data?.liveNow?.items ?? [];
  const running = (inProgress?.count ?? 0) > 0 || live.length > 0;

  return (
    // Below 1280px the two columns dissolve into one, with what is running under what needs attention.
    <div className="flex flex-col gap-8 xl:grid xl:grid-cols-[minmax(0,1fr)_22.5rem] xl:items-start xl:gap-6">
      <div className="contents xl:flex xl:min-w-0 xl:flex-col xl:gap-8">
        {home.isPending ? <AttentionSkeleton className="order-1" /> : null}
        {home.isError && !home.data ? (
          <div className="order-1">
            <ErrorState
              title="What needs your attention could not be loaded"
              description="The server did not answer. Your videos are safe."
              error={home.error}
              onRetry={() => {
                void home.refetch();
              }}
            />
          </div>
        ) : null}
        {attention && attention.total > 0 ? <AttentionList attention={attention} className="order-1" /> : null}
        <div className="order-3 min-w-0">
          <RecentVideos title="Recent videos" shown={6} columns={3} total={total} />
        </div>
      </div>
      <div className="contents xl:flex xl:flex-col xl:gap-6">
        {home.isPending ? <InProgressSkeleton /> : null}
        {running ? (
          <div className="order-2 grid items-start gap-6 md:grid-cols-2 xl:contents">
            {inProgress && inProgress.count > 0 ? <InProgressCard inProgress={inProgress} /> : null}
            {live.length > 0 ? <LiveNowCard streams={live} /> : null}
          </div>
        ) : null}
        {canManage ? (
          <div className="order-4 max-md:hidden">
            <ApiLinksCard />
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** The signed-in landing page. */
export function HomePage({ userName }: { userName: string }) {
  const { id: orgId, name: orgName } = useActiveOrg();
  const canEdit = useCanEdit();
  const actions = useCreateActions();
  const total = useQuery(videoCountQueryOptions(orgId));
  const firstDay = canEdit && total.data === 0;
  const name = firstName(userName);
  const greeting = firstDay ? "Welcome" : "Welcome back";

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={name ? `${greeting}, ${name}` : greeting}
        description={firstDay ? `${orgName} has no videos yet. Start with one, the rest can wait.` : undefined}
        actionsFromMd
        actions={
          canEdit ? (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  actions.upload("url");
                }}
              >
                Import from URL
              </Button>
              <Button
                onClick={() => {
                  actions.upload("file");
                }}
              >
                <Upload01 />
                Upload
              </Button>
            </div>
          ) : undefined
        }
      />
      {firstDay ? <FirstDay /> : canEdit ? <EditorHome total={total.data} /> : <ViewerHome total={total.data} />}
    </div>
  );
}
