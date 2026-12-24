import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { UserPlus01 } from "@untitledui/icons";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { MemberRow } from "#app/features/members/api/member-queries";
import type { MemberActions } from "#app/features/members/components/members-list";
import type { MembersSearch } from "#app/features/members/validator/member-schema";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { PageHeader } from "#app/components/page-header";
import { folderAccessQueryOptions, useSetFolderAccess } from "#app/features/members/api/folder-access";
import { useChangeMemberRole, useInviteMember, useRemoveMember } from "#app/features/members/api/member-mutations";
import {
  invitationsQueryOptions,
  memberListQueryOptions,
  membersQueryOptions,
} from "#app/features/members/api/member-queries";
import { ChangeRoleDialog } from "#app/features/members/components/change-role-dialog";
import { FolderAccessDialog } from "#app/features/members/components/folder-access-dialog";
import { InvitationsTab } from "#app/features/members/components/invitations-tab";
import { InviteMemberDialog } from "#app/features/members/components/invite-member-dialog";
import { MembersTab } from "#app/features/members/components/members-tab";
import { useActiveOrg } from "#app/features/organizations";
import { assignableRoles, canManageMembers } from "#app/lib/permissions";

function Count({ value }: { value: number | undefined }) {
  return value ? (
    <Badge variant="outline" className="tabular-nums">
      {value.toLocaleString("en-US")}
    </Badge>
  ) : null;
}

interface MembersPageProps {
  currentUserId: string;
  /** `log`: the server has no SMTP, so invitation emails reach nobody. */
  emailDelivery: "smtp" | "log";
  /** The tab, search, filter, order and page, kept in the address. */
  search: MembersSearch;
  onSearchChange: (next: MembersSearch) => void;
}

/** Who can work in the organization, what each person can do, and who is invited. */
export function MembersPage({ currentUserId, emailDelivery, search, onSearchChange }: MembersPageProps) {
  const { id: orgId, name, role } = useActiveOrg();
  const canManage = canManageMembers(role);
  const counts = useQuery(memberListQueryOptions(orgId, { page: 1, limit: 1 }));
  const invitations = useQuery({ ...invitationsQueryOptions(orgId), enabled: canManage });
  const folderAccess = useQuery({ ...folderAccessQueryOptions(orgId), enabled: canManage });
  const inviters = useQuery({ ...membersQueryOptions(orgId), enabled: canManage && search.tab === "invitations" });
  const invite = useInviteMember();
  const changeRole = useChangeMemberRole();
  const remove = useRemoveMember();
  const setFolderAccess = useSetFolderAccess();
  const [inviting, setInviting] = useState(false);
  const [askingRole, setAskingRole] = useState<MemberRow | null>(null);
  const [editingFolders, setEditingFolders] = useState<MemberRow | null>(null);
  const [removing, setRemoving] = useState<MemberRow | null>(null);
  const folders = folderAccess.data?.folders ?? [];
  const firstName = removing?.name.split(" ")[0] || removing?.name;

  const actions: MemberActions = {
    busy: changeRole.isPending,
    changeRole: (member, next) => {
      changeRole.mutate({ memberId: member.id, role: next, name: member.name });
    },
    askRole: setAskingRole,
    editFolders: setEditingFolders,
    remove: setRemoving,
  };
  const list = (
    <MembersTab
      search={search}
      onSearchChange={onSearchChange}
      viewer={{ userId: currentUserId, role, canManage }}
      actions={actions}
    />
  );

  return (
    <>
      <PageHeader
        tight
        title="Members"
        description={
          canManage ? (
            <>
              Who can work in {name}
              <span className="max-md:hidden">, and what each person can do</span>.
            </>
          ) : (
            `Everyone in ${name}. Ask an admin to change a role.`
          )
        }
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setInviting(true);
              }}
            >
              <UserPlus01 />
              Invite people
            </Button>
          ) : undefined
        }
      />
      {canManage ? (
        <Tabs
          value={search.tab ?? "members"}
          onValueChange={(next: unknown) => {
            onSearchChange({ ...search, tab: next === "invitations" ? "invitations" : undefined });
          }}
        >
          <TabsList aria-label="Members">
            <TabsTrigger value="members">
              Members
              <Count value={counts.data?.organizationTotal} />
            </TabsTrigger>
            <TabsTrigger value="invitations">
              Invitations
              <Count value={invitations.data?.length} />
            </TabsTrigger>
          </TabsList>
          <TabsContent value="members">{list}</TabsContent>
          <TabsContent value="invitations">
            <InvitationsTab
              folders={folders}
              emailDelivery={emailDelivery}
              inviters={new Map(inviters.data?.map((member) => [member.userId, member.user.name]))}
            />
          </TabsContent>
        </Tabs>
      ) : (
        list
      )}

      <InviteMemberDialog
        open={inviting}
        onOpenChange={setInviting}
        roles={assignableRoles(role)}
        folders={folders}
        organizationName={name}
        onInvite={(input) => invite.mutateAsync(input)}
        emailDelivery={emailDelivery}
      />
      <ChangeRoleDialog
        member={askingRole}
        roles={assignableRoles(role)}
        onChange={actions.changeRole}
        onClose={() => {
          setAskingRole(null);
        }}
      />
      <FolderAccessDialog
        target={
          editingFolders
            ? {
                userId: editingFolders.userId,
                name: editingFolders.name,
                restricted: editingFolders.folderRestricted ?? false,
                folderIds: editingFolders.folders.map((folder) => folder.id),
              }
            : null
        }
        folders={folders}
        onClose={() => {
          setEditingFolders(null);
        }}
        onSave={(values) => setFolderAccess.mutateAsync({ userId: editingFolders?.userId ?? "", ...values })}
      />
      <ConfirmDialog
        destructive
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={`Remove ${removing?.name ?? "this person"}?`}
        description={`${firstName ?? "They"} loses access to the videos of ${name} at once. What ${firstName ?? "they"} uploaded stays.`}
        confirmLabel="Remove from organization"
        pending={remove.isPending}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
            },
          });
        }}
      />
    </>
  );
}
