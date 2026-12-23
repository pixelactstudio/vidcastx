import { useState } from "react";
import { useQuery } from "@tanstack/react-query";

import { Button } from "@vidcastx/ui/components/button";

import type { OrgRole } from "#app/lib/permissions";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { SettingRow } from "#app/components/setting-row";
import { SettingsSection } from "#app/components/settings-section";
import { memberListQueryOptions } from "#app/features/members";
import { useActiveOrg } from "#app/features/organizations";
import { useLeaveOrganization } from "#app/features/settings/api/organization-mutations";

const YOU_ARE: Record<OrgRole, string> = {
  owner: "You are an owner",
  admin: "You are an admin",
  member: "You are a member",
  viewer: "You are a viewer",
};

/** Someone who manages a child organization through its parent has no membership here to leave. */
function ParentAccess({ role }: { role: OrgRole }) {
  const { id: orgId, organizations } = useActiveOrg();
  const parent = organizations.find((organization) => organization.id === orgId)?.parent?.name ?? "the parent";
  return (
    <SettingsSection title="Your membership" description="Your role decides what you can change.">
      <SettingRow
        title={`${YOU_ARE[role]}, through ${parent}`}
        description={`The owners and admins of ${parent} manage this organization. You are not a member of it yourself.`}
      />
    </SettingsSection>
  );
}

export function MembershipSection() {
  const { viaParent, role } = useActiveOrg();
  return viaParent ? <ParentAccess role={role} /> : <OwnMembership />;
}

function OwnMembership() {
  const { id: orgId, name, role } = useActiveOrg();
  const owners = useQuery(memberListQueryOptions(orgId, { page: 1, role: "owner" }));
  const leave = useLeaveOrganization();
  const [confirming, setConfirming] = useState(false);
  const onlyOwner = role === "owner" && (owners.data?.total ?? 1) < 2;

  return (
    <>
      <SettingsSection title="Your membership" description="Your role decides what you can change.">
        <SettingRow
          title={YOU_ARE[role]}
          description={
            onlyOwner
              ? "The only owner cannot leave. Make another owner first."
              : "If you leave, you need a new invitation to come back."
          }
          className="max-md:flex-col max-md:gap-3"
        >
          <Button
            variant="outline"
            disabled={onlyOwner}
            onClick={() => {
              setConfirming(true);
            }}
          >
            Leave organization
          </Button>
        </SettingRow>
      </SettingsSection>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Leave ${name}?`}
        description="You lose access to its videos, live streams and keys until someone invites you again."
        confirmLabel="Leave organization"
        destructive
        pending={leave.isPending}
        onConfirm={() => {
          leave.mutate();
        }}
      />
    </>
  );
}
