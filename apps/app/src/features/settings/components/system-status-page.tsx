import { useQuery } from "@tanstack/react-query";
import { Lock01, RefreshCw01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Spinner } from "@vidcastx/ui/components/spinner";

import type { SystemStatus } from "#app/features/settings/api/system-status";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg } from "#app/features/organizations";
import { systemStatusQueryOptions } from "#app/features/settings/api/system-status";
import { IssuesSection } from "#app/features/settings/components/system/issues-section";
import { QueuesPending, QueuesSection } from "#app/features/settings/components/system/queues-section";
import { ServerFacts } from "#app/features/settings/components/system/server-facts";

const ABOUT = "Its connections, workers, queues and optional parts.";

function Description({ status }: { status: SystemStatus | undefined }) {
  if (!status) return ABOUT;
  const at = new Date(status.checkedAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return (
    <>
      <span className="max-md:hidden">{ABOUT} </span>
      Checked at {at}.
    </>
  );
}

/** The problems and the facts beside them, under the head's wider gap. */
const COLUMNS = "mt-4 md:mt-3 flex flex-col gap-10 xl:flex-row xl:items-start xl:gap-12";

/** The page while the server is being checked: the same two columns, greyed. */
function StatusLoading() {
  return (
    <div className={COLUMNS}>
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <Skeleton className="h-16 w-full rounded-xl" />
        <QueuesPending />
      </div>
      <div aria-hidden className="flex min-w-0 flex-col gap-8 xl:w-80 xl:shrink-0">
        {/* The connections, then the optional parts. */}
        {[3, 8].map((rows) => (
          <div key={rows} className="flex flex-col gap-4">
            {Array.from({ length: rows }, (_, index) => (
              <Skeleton key={index} className="h-5 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function ServerStatus() {
  const { id: orgId } = useActiveOrg();
  const status = useQuery(systemStatusQueryOptions(orgId));

  function body() {
    if (status.data) {
      return (
        <div className={COLUMNS}>
          <div className="flex min-w-0 flex-1 flex-col gap-10">
            <IssuesSection status={status.data} />
            <QueuesSection status={status.data} />
          </div>
          <div className="flex min-w-0 flex-col gap-8 xl:w-80 xl:shrink-0">
            <ServerFacts status={status.data} />
          </div>
        </div>
      );
    }
    if (!status.isError) return <StatusLoading />;
    return (
      <ErrorState
        title="The server could not be checked"
        error={status.error}
        note="If this goes on, look at the log of the API on the machine itself."
        onRetry={() => {
          void status.refetch();
        }}
      />
    );
  }

  return (
    <>
      <PageHeader
        title="System"
        description={<Description status={status.data} />}
        actions={
          <Button
            variant="outline"
            disabled={status.isFetching}
            onClick={() => {
              void status.refetch();
            }}
          >
            {status.isFetching ? <Spinner /> : <RefreshCw01 />}
            {status.isFetching ? "Checking" : "Check again"}
          </Button>
        }
      />
      {body()}
    </>
  );
}

/** Everyone else gets to know whom to ask. */
function OwnersOnly() {
  const { id: orgId, name } = useActiveOrg();
  const members = useQuery(membersQueryOptions(orgId));
  const owner = members.data?.find((member) => member.role === "owner")?.user.name;
  return (
    <>
      <PageHeader title="System" description={ABOUT} />
      <EmptyState
        icon={Lock01}
        title="Owners only"
        description={
          owner
            ? `${owner} owns ${name} and can see how the server is doing.`
            : "Only an owner of this organization can see how the server is doing."
        }
      />
    </>
  );
}

/** The instance's status page (WEB-32), for organization owners. */
export function SystemStatusPage() {
  const { role } = useActiveOrg();
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">{role === "owner" ? <ServerStatus /> : <OwnersOnly />}</div>
  );
}
