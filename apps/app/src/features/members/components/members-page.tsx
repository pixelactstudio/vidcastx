import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Mail, UserPlus, UserMinus } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { NativeSelect, NativeSelectOption } from "@vidcastx/ui/components/native-select";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

import type { FolderAccessEntry } from "#app/features/members/api/folder-access";
import type { OrgRole } from "#app/lib/permissions";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyButton } from "#app/components/copy-button";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { env } from "#app/env";
import { folderAccessQueryOptions, useSetFolderAccess } from "#app/features/members/api/folder-access";
import {
  useCancelInvitation,
  useChangeMemberRole,
  useInviteMember,
  useRemoveMember,
  useResendInvitation,
} from "#app/features/members/api/member-mutations";
import { invitationsQueryOptions, membersQueryOptions } from "#app/features/members/api/member-queries";
import { FolderAccessDialog } from "#app/features/members/components/folder-access-dialog";
import { InviteMemberDialog } from "#app/features/members/components/invite-member-dialog";
import { invitationLink, isInvitationExpired } from "#app/features/members/utils/invitation";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { useActiveOrg } from "#app/features/organizations";
import { initialsOf } from "#app/lib/initials";
import { assignableRoles, canManageMembers, canModifyMember, parseOrgRole } from "#app/lib/permissions";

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

function folderAccessLabel(entry: FolderAccessEntry): string {
  if (!entry.restricted) return "Everything";
  if (entry.folders.length === 0) return "No folders";
  return entry.folders.map((folder) => folder.name).join(", ");
}

function FolderAccessCell({
  entry,
  onEdit,
}: {
  entry: FolderAccessEntry | undefined;
  onEdit: ((entry: FolderAccessEntry) => void) | undefined;
}) {
  if (!entry) return <span className="text-muted-foreground text-sm">Everything</span>;
  const label = folderAccessLabel(entry);
  if (!onEdit) return <span className="text-muted-foreground text-sm">{label}</span>;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="max-w-full justify-start truncate"
      aria-label={`Folder access of ${entry.name}`}
      onClick={() => {
        onEdit(entry);
      }}
    >
      {entry.restricted ? <Badge variant="outline">Limited</Badge> : null}
      <span className="truncate">{label}</span>
    </Button>
  );
}

function MembersTable({
  members,
  actorRole,
  currentUserId,
  onRemove,
  folderAccess,
  onEditFolders,
}: {
  members: MemberRow[];
  actorRole: OrgRole;
  currentUserId: string;
  onRemove: (member: MemberRow) => void;
  /** Folder access by user id, for managers; undefined hides the column. */
  folderAccess: Map<string, FolderAccessEntry> | undefined;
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
                <TableCell className="text-muted-foreground hidden sm:table-cell">
                  <LocalDate value={member.createdAt} />
                </TableCell>
                <TableCell className="text-right">
                  {editable ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        onRemove(member);
                      }}
                    >
                      Remove
                    </Button>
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

function PendingInvitations({ canManage }: { canManage: boolean }) {
  const { id: orgId } = useActiveOrg();
  const invitations = useQuery({ ...invitationsQueryOptions(orgId), enabled: canManage });
  const cancel = useCancelInvitation();
  const resend = useResendInvitation();
  if (!canManage || !invitations.data || invitations.data.length === 0) return null;

  return (
    <section className="flex flex-col gap-3" aria-label="Pending invitations">
      <h2 className="text-sm font-medium">Pending invitations</h2>
      <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
        <Table>
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead>Email</TableHead>
              <TableHead className="w-44">Role</TableHead>
              <TableHead className="hidden w-40 sm:table-cell">Expires</TableHead>
              <TableHead className="w-0">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {invitations.data.map((invitation) => {
              const expired = isInvitationExpired(invitation.expiresAt);
              const role = parseOrgRole(invitation.role) ?? "member";
              return (
                <TableRow key={invitation.id}>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <span className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full">
                        <Mail className="size-3.5" aria-hidden />
                      </span>
                      <span className="truncate">{invitation.email}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="secondary">{ROLE_LABELS[role]}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground hidden sm:table-cell">
                    {expired ? <Badge variant="outline">Expired</Badge> : <LocalDate value={invitation.expiresAt} />}
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      {expired ? null : (
                        <CopyButton value={invitationLink(env.VITE_APP_URL, invitation.id)} label="Copy link" />
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={resend.isPending}
                        onClick={() => {
                          resend.mutate({ email: invitation.email, role });
                        }}
                      >
                        {expired ? "Re-invite" : "Resend"}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={cancel.isPending}
                        onClick={() => {
                          cancel.mutate(invitation.id);
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}

export function MembersPage({
  currentUserId,
  emailDelivery,
}: {
  currentUserId: string;
  /** `log`: the server has no SMTP, so invitation emails reach nobody. */
  emailDelivery: "smtp" | "log";
}) {
  const { id: orgId, role } = useActiveOrg();
  const members = useMembersData();
  const invite = useInviteMember();
  const remove = useRemoveMember();
  const [inviting, setInviting] = useState(false);
  const [removing, setRemoving] = useState<MemberRow | null>(null);
  const canManage = canManageMembers(role);
  const folderAccess = useQuery({ ...folderAccessQueryOptions(orgId), enabled: canManage });
  const setFolderAccess = useSetFolderAccess();
  const [editingFolders, setEditingFolders] = useState<FolderAccessEntry | null>(null);
  const accessByUser = folderAccess.data
    ? new Map(folderAccess.data.members.map((entry) => [entry.userId, entry]))
    : undefined;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Members"
        description={
          canManage
            ? "Invite people and choose what they can do."
            : "Everyone in this organization. Ask an admin to change roles."
        }
        actions={
          canManage ? (
            <Button
              onClick={() => {
                setInviting(true);
              }}
            >
              <UserPlus />
              Invite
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
        <MembersTable
          members={members.data}
          actorRole={role}
          currentUserId={currentUserId}
          onRemove={setRemoving}
          folderAccess={accessByUser}
          onEditFolders={setEditingFolders}
        />
      ) : null}
      {canManage && emailDelivery === "log" ? (
        <p className="bg-muted text-muted-foreground rounded-md p-3 text-sm">
          This server has no email set up, so invitations are not emailed. Copy each invitation&apos;s link and send it
          yourself.
        </p>
      ) : null}
      <PendingInvitations canManage={canManage} />

      <InviteMemberDialog
        open={inviting}
        onOpenChange={setInviting}
        roles={assignableRoles(role)}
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
        title="Remove this member?"
        description={`${removing?.user.name ?? "They"} loses access to this organization's videos. Their uploads stay.`}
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
