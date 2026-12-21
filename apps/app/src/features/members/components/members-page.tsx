import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Lock, MoreHorizontal, Trash2, UserMinus, UserPlus } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Input } from "@vidcastx/ui/components/input";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { FolderAccessEntry } from "#app/features/members/api/folder-access";
import type { OrgRole } from "#app/lib/permissions";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { folderAccessQueryOptions, useSetFolderAccess } from "#app/features/members/api/folder-access";
import { useChangeMemberRole, useInviteMember, useRemoveMember } from "#app/features/members/api/member-mutations";
import { membersQueryOptions, twoFactorStatusQueryOptions } from "#app/features/members/api/member-queries";
import { FolderAccessDialog } from "#app/features/members/components/folder-access-dialog";
import { InviteMemberDialog } from "#app/features/members/components/invite-member-dialog";
import { PendingInvitations } from "#app/features/members/components/pending-invitations";
import { folderLimitLabel } from "#app/features/members/utils/folder-label";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { initialsOf } from "#app/lib/initials";
import { assignableRoles, canManageMembers, canModifyMember, ORG_ROLES, parseOrgRole } from "#app/lib/permissions";

type MemberRow = NonNullable<ReturnType<typeof useMembersData>["data"]>[number];

function useMembersData() {
  const { id: orgId } = useActiveOrg();
  return useQuery(membersQueryOptions(orgId));
}

function RoleCell({ member, actorRole, editable }: { member: MemberRow; actorRole: OrgRole; editable: boolean }) {
  const changeRole = useChangeMemberRole();
  const role = parseOrgRole(member.role) ?? "member";
  if (!editable) return <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>;

  return (
    <NativeSelect
      size="sm"
      aria-label={`Role of ${member.user.name}`}
      value={role}
      disabled={changeRole.isPending}
      onChange={(event) => {
        const chosen = assignableRoles(actorRole).find((candidate) => candidate === event.target.value);
        if (chosen) changeRole.mutate({ memberId: member.id, role: chosen });
      }}
    >
      {assignableRoles(actorRole).map((option) => (
        <NativeSelectOption key={option} value={option}>
          {ROLE_LABELS[option]}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function FolderAccessCell({
  entry,
  onEdit,
}: {
  entry: FolderAccessEntry | undefined;
  onEdit: ((entry: FolderAccessEntry) => void) | undefined;
}) {
  if (!entry) return <span className="text-muted-foreground text-sm">Everything</span>;
  const names = entry.folders.map((folder) => folder.name);
  const label = folderLimitLabel(entry.restricted ? names : null);
  if (!onEdit) return <span className="text-muted-foreground text-sm">{label}</span>;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="max-w-full justify-start truncate"
      aria-label={`Folder access of ${entry.name}`}
      title={entry.restricted ? names.join(", ") : undefined}
      onClick={() => {
        onEdit(entry);
      }}
    >
      {entry.restricted ? <Lock aria-hidden /> : null}
      <span className="truncate">{label}</span>
    </Button>
  );
}

function TwoFactorBadge({ enabled }: { enabled: boolean | undefined }) {
  if (enabled === undefined) return null;
  return enabled ? <Badge variant="success">On</Badge> : <Badge variant="warning">Off</Badge>;
}

function MembersTable({
  members,
  actorRole,
  currentUserId,
  onRemove,
  folderAccess,
  twoFactor,
  onEditFolders,
}: {
  members: MemberRow[];
  actorRole: OrgRole;
  currentUserId: string;
  onRemove: (member: MemberRow) => void;
  /** Folder access by user id, for managers; undefined hides the column. */
  folderAccess: Map<string, FolderAccessEntry> | undefined;
  /** Whether each member has two-factor on, by user id, for managers; undefined hides the column. */
  twoFactor: ReadonlyMap<string, boolean> | undefined;
  onEditFolders: (entry: FolderAccessEntry) => void;
}) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead className="w-44">Role</TableHead>
            {folderAccess ? <TableHead className="hidden w-48 md:table-cell">Folders</TableHead> : null}
            {twoFactor ? <TableHead className="hidden w-28 lg:table-cell">Two-factor</TableHead> : null}
            <TableHead className="hidden w-40 sm:table-cell">Joined</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => {
            const isSelf = member.userId === currentUserId;
            const targetRole = parseOrgRole(member.role) ?? "member";
            const editable = canModifyMember({ actor: actorRole, target: targetRole, isSelf });
            return (
              <TableRow key={member.id}>
                <TableCell>
                  <div className="flex items-center gap-3">
                    <Avatar>
                      {member.user.image ? <AvatarImage src={member.user.image} alt="" /> : null}
                      <AvatarFallback className="text-sm">
                        {initialsOf(member.user.name || member.user.email)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {member.user.name}
                        {isSelf ? <span className="text-muted-foreground font-normal"> (you)</span> : null}
                      </p>
                      <p className="text-muted-foreground truncate text-sm">{member.user.email}</p>
                    </div>
                  </div>
                </TableCell>
                <TableCell>
                  <RoleCell member={member} actorRole={actorRole} editable={editable} />
                </TableCell>
                {folderAccess ? (
                  <TableCell className="hidden max-w-48 md:table-cell">
                    <FolderAccessCell
                      entry={folderAccess.get(member.userId)}
                      onEdit={editable ? onEditFolders : undefined}
                    />
                  </TableCell>
                ) : null}
                {twoFactor ? (
                  <TableCell className="hidden lg:table-cell">
                    <TwoFactorBadge enabled={twoFactor.get(member.userId)} />
                  </TableCell>
                ) : null}
                <TableCell className="text-muted-foreground hidden sm:table-cell">
                  <LocalDate value={member.createdAt} />
                </TableCell>
                <TableCell className="text-right">
                  {editable ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${member.user.name}`} />
                        }
                      >
                        <MoreHorizontal />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-56">
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => {
                            onRemove(member);
                          }}
                        >
                          <Trash2 />
                          Remove from organization
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : null}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

/** "14 people in Acme." once the list is in. */
function peopleIn(count: number | undefined, organizationName: string): string {
  if (count === undefined) return `Everyone in ${organizationName}.`;
  return `${String(count)} ${count === 1 ? "person" : "people"} in ${organizationName}.`;
}

export function MembersPage({
  currentUserId,
  emailDelivery,
}: {
  currentUserId: string;
  /** `log`: the server has no SMTP, so invitation emails reach nobody. */
  emailDelivery: "smtp" | "log";
}) {
  const { id: orgId, name, role } = useActiveOrg();
  const members = useMembersData();
  const invite = useInviteMember();
  const remove = useRemoveMember();
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<MemberRow | null>(null);
  const canManage = canManageMembers(role);
  const folderAccess = useQuery({ ...folderAccessQueryOptions(orgId), enabled: canManage });
  const setFolderAccess = useSetFolderAccess();
  const [editingFolders, setEditingFolders] = useState<FolderAccessEntry | null>(null);
  const twoFactor = useQuery({ ...twoFactorStatusQueryOptions(orgId), enabled: canManage });
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<OrgRole | "all">("all");
  const needle = search.trim().toLowerCase();
  const shown = members.data?.filter(
    (member) =>
      (roleFilter === "all" || member.role === roleFilter) &&
      `${member.user.name} ${member.user.email}`.toLowerCase().includes(needle),
  );
  const inviters = new Map(members.data?.map((member) => [member.userId, member.user.name]));
  const accessByUser = folderAccess.data
    ? new Map(folderAccess.data.members.map((entry) => [entry.userId, entry]))
    : undefined;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title="Members"
        description={`${peopleIn(members.data?.length, name)} ${
          canManage ? "Owners and admins manage members and invitations." : "Ask an admin to change roles."
        }`}
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setInviting(true);
              }}
            >
              <UserPlus />
              Invite member
            </Button>
          ) : undefined
        }
      />

      {members.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {members.isError ? (
        <ErrorState
          title="Could not load the members"
          error={members.error}
          onRetry={() => {
            void members.refetch();
          }}
        />
      ) : null}
      {members.data ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Input
              type="search"
              aria-label="Search members"
              placeholder="Search members"
              className="max-w-72"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
            <NativeSelect
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(event) => {
                setRoleFilter(parseOrgRole(event.target.value) ?? "all");
              }}
            >
              <NativeSelectOption value="all">All roles</NativeSelectOption>
              {ORG_ROLES.map((option) => (
                <NativeSelectOption key={option} value={option}>
                  {ROLE_LABELS[option]}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          {shown?.length === 0 ? <p className="text-muted-foreground text-sm">No member matches.</p> : null}
          <MembersTable
            members={shown ?? []}
            actorRole={role}
            currentUserId={currentUserId}
            onRemove={setRemoving}
            folderAccess={accessByUser}
            twoFactor={
              twoFactor.data
                ? new Map(twoFactor.data.map((entry) => [entry.userId, entry.twoFactorEnabled]))
                : undefined
            }
            onEditFolders={setEditingFolders}
          />
        </div>
      ) : null}
      {canManage && emailDelivery === "log" ? (
        <p className="bg-muted text-muted-foreground rounded-md p-3 text-sm">
          This server has no email set up, so invitations are not emailed. Copy each invitation&apos;s link and send it
          yourself.
        </p>
      ) : null}
      {canManage ? <PendingInvitations folders={folderAccess.data?.folders ?? []} inviters={inviters} /> : null}

      <InviteMemberDialog
        open={inviting}
        onOpenChange={setInviting}
        roles={assignableRoles(role)}
        folders={folderAccess.data?.folders ?? []}
        organizationName={name}
        onInvite={(input) => invite.mutateAsync(input)}
        emailDelivery={emailDelivery}
      />
      <FolderAccessDialog
        entry={editingFolders}
        folders={folderAccess.data?.folders ?? []}
        onOpenChange={(open) => {
          if (!open) setEditingFolders(null);
        }}
        onSave={(values) => setFolderAccess.mutateAsync({ userId: editingFolders?.userId ?? "", ...values })}
      />
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        icon={UserMinus}
        title={`Remove ${removing?.user.name ?? "this member"}?`}
        description="They lose access to this organization at once. Videos they uploaded stay in the library."
        confirmLabel="Remove member"
        destructive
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
    </div>
  );
}
