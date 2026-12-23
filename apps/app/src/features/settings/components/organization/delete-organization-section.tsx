import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { SettingRow } from "#app/components/setting-row";
import { SettingsSection } from "#app/components/settings-section";
import { memberListQueryOptions } from "#app/features/members";
import { useActiveOrg } from "#app/features/organizations";
import { useDeleteOrganization } from "#app/features/settings/api/organization-mutations";
import { videoCountQueryOptions } from "#app/features/videos";

function counted(count: number, word: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? word : `${word}s`}`;
}

export function DeleteOrganizationSection() {
  const { id: orgId, name } = useActiveOrg();
  const videos = useQuery(videoCountQueryOptions(orgId));
  const members = useQuery(memberListQueryOptions(orgId, { page: 1, role: "owner" }));
  const remove = useDeleteOrganization();
  const [open, setOpen] = useState(false);
  const people = members.data?.organizationTotal;
  const held =
    videos.data === undefined || people === undefined
      ? null
      : `${counted(videos.data, "video")}, ${counted(people, "member")}`;

  return (
    <>
      <SettingsSection
        title="Delete the organization"
        description="Everyone loses access at once. After 30 days its videos, live streams, API keys and webhooks are gone for good."
      >
        <SettingRow title={`Delete ${name}`} description={held} className="max-md:flex-col max-md:gap-3">
          <Button
            variant="destructive-outline"
            onClick={() => {
              setOpen(true);
            }}
          >
            Delete organization
          </Button>
        </SettingRow>
      </SettingsSection>
      <ConfirmDialog
        destructive
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${name}?`}
        description={
          held === null || videos.data === undefined || people === undefined
            ? "Every member loses access at once. After 30 days everything in it is gone for good."
            : `All ${counted(people, "member")} lose access at once. After 30 days the ${counted(videos.data, "video")} and everything else in it are gone for good.`
        }
        phrase={name}
        confirmLabel="Delete organization"
        pending={remove.isPending}
        onConfirm={() => {
          remove.mutate();
        }}
      />
    </>
  );
}
