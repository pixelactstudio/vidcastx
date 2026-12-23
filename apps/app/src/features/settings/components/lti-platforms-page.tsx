import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import { ltiPlatformsQueryOptions } from "#app/features/settings/api/lti-platforms";
import { PlatformsPending, PlatformsSection } from "#app/features/settings/components/lti/platforms-section";
import { RegisterDialog } from "#app/features/settings/components/lti/register-dialog";
import { ToolSection } from "#app/features/settings/components/lti/tool-section";

function Description() {
  return (
    <>
      <span className="max-md:hidden">
        Teachers pick a video in Canvas, Moodle or any LTI 1.3 platform, students watch it in the course.
      </span>
      <span className="md:hidden">Teachers pick a video, students watch it in the course.</span>
    </>
  );
}

function Platforms({ orgId }: { orgId: string }) {
  const list = useQuery(ltiPlatformsQueryOptions(orgId));
  if (list.data) {
    return (
      <div>
        <PlatformsSection orgId={orgId} platforms={list.data.data} />
        <ToolSection tool={list.data.tool} />
      </div>
    );
  }
  if (!list.isError) {
    return (
      <div role="status" aria-label="Loading the learning platforms">
        <PlatformsPending />
        <ToolSection />
      </div>
    );
  }
  return (
    <ErrorState
      title="The learning platforms could not be loaded"
      error={list.error}
      note="Course links keep working."
      onRetry={() => {
        void list.refetch();
      }}
    />
  );
}

/** Learning platforms (LMS) that open the organization's videos as an LTI 1.3 tool (MKT-26). */
export function LtiPlatformsPage() {
  const { id: orgId } = useActiveOrg();
  const canManage = useCanManage();
  const [registering, setRegistering] = useState(false);
  return (
    <div className="flex w-full flex-col gap-6 md:gap-8">
      <PageHeader
        title="Learning platforms"
        description={<Description />}
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setRegistering(true);
              }}
            >
              <Plus />
              Register a platform
            </Button>
          ) : undefined
        }
      />
      {canManage ? (
        <>
          <Platforms orgId={orgId} />
          <RegisterDialog orgId={orgId} open={registering} onOpenChange={setRegistering} />
        </>
      ) : (
        <RestrictedState what="learning platforms" need="if you want to use the videos in your courses" />
      )}
    </div>
  );
}
