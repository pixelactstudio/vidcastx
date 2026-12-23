import type { Column } from "#app/components/data-table";
import type { MemberRow } from "#app/features/members/api/member-queries";
import type { MembersSearch } from "#app/features/members/validator/member-schema";
import type { OrgRole } from "#app/lib/permissions";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";

import { DataTable } from "#app/components/data-table";
import { ListRow } from "#app/components/list-row";
import { LocalDate } from "#app/components/local-date";
import { StatusBadge } from "#app/components/status-badge";
import { MemberMenu } from "#app/features/members/components/member-menu";
import { RoleMenu } from "#app/features/members/components/role-menu";
import { folderLimitLabel } from "#app/features/members/utils/folder-label";
import { ROLE_LABELS } from "#app/features/members/utils/role-labels";
import { initialsOf } from "#app/lib/initials";
import { assignableRoles, canModifyMember, parseOrgRole } from "#app/lib/permissions";

export interface MemberActions {
  changeRole: (member: MemberRow, role: OrgRole) => void;
  askRole: (member: MemberRow) => void;
  editFolders: (member: MemberRow) => void;
  remove: (member: MemberRow) => void;
  busy: boolean;
}

interface Viewer {
  userId: string;
  role: OrgRole;
  canManage: boolean;
}

function roleOf(member: MemberRow): OrgRole {
  return parseOrgRole(member.role) ?? "member";
}

function isEditable(member: MemberRow, viewer: Viewer): boolean {
  return canModifyMember({ actor: viewer.role, target: roleOf(member), isSelf: member.userId === viewer.userId });
}

/** Folder limits only apply to members and viewers. */
function limitable(member: MemberRow): boolean {
  const role = roleOf(member);
  return role === "member" || role === "viewer";
}

function folderNames(member: MemberRow): string[] | null {
  return member.folderRestricted ? member.folders.map((folder) => folder.name) : null;
}

function Person({ member }: { member: MemberRow }) {
  return (
    <Avatar>
      {member.image ? <AvatarImage src={member.image} alt="" /> : null}
      <AvatarFallback className="text-sm">{initialsOf(member.name || member.email)}</AvatarFallback>
    </Avatar>
  );
}

function Name({ member, viewer }: { member: MemberRow; viewer: Viewer }) {
  return (
    <>
      {member.name}
      {member.userId === viewer.userId ? " (you)" : null}
    </>
  );
}

function Menu({
  member,
  viewer,
  actions,
  phone = false,
}: {
  member: MemberRow;
  viewer: Viewer;
  actions: MemberActions;
  phone?: boolean;
}) {
  if (!isEditable(member, viewer)) return null;
  return (
    <MemberMenu
      name={member.name}
      onChangeRole={
        phone
          ? () => {
              actions.askRole(member);
            }
          : undefined
      }
      onFolders={
        limitable(member)
          ? () => {
              actions.editFolders(member);
            }
          : undefined
      }
      onRemove={() => {
        actions.remove(member);
      }}
    />
  );
}

function columns(viewer: Viewer, actions: MemberActions): Column<MemberRow>[] {
  const all: (Column<MemberRow> | false)[] = [
    {
      key: "name",
      header: "Name",
      sortable: true,
      cell: (member) => (
        <div className="flex items-center gap-3">
          <Person member={member} />
          <div className="flex min-w-0 flex-col">
            <span className="text-foreground truncate font-medium">
              <Name member={member} viewer={viewer} />
            </span>
            <span className="text-muted-foreground truncate">{member.email}</span>
          </div>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      sortable: true,
      cell: (member) =>
        isEditable(member, viewer) ? (
          <RoleMenu
            name={member.name}
            role={roleOf(member)}
            roles={assignableRoles(viewer.role)}
            disabled={actions.busy}
            onChange={(role) => {
              actions.changeRole(member, role);
            }}
          />
        ) : (
          ROLE_LABELS[roleOf(member)]
        ),
    },
    viewer.canManage && {
      key: "folders",
      header: "Folders",
      cell: (member) => folderLimitLabel(folderNames(member)),
    },
    { key: "joined", header: "Joined", sortable: true, cell: (member) => <LocalDate value={member.joinedAt} /> },
    viewer.canManage && {
      key: "two-factor",
      header: "Two-factor",
      className: "max-xl:hidden",
      cell: (member) => (member.twoFactorEnabled ? "On" : <StatusBadge status="Warning">Off</StatusBadge>),
    },
    viewer.canManage && {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      className: "w-12 text-right",
      cell: (member) => <Menu member={member} viewer={viewer} actions={actions} />,
    },
  ];
  return all.filter((column) => column !== false);
}

function phoneLine(member: MemberRow): string {
  const role = ROLE_LABELS[roleOf(member)];
  const names = folderNames(member);
  return names === null ? role : `${role} · ${folderLimitLabel(names, 1)}`;
}

/** The people of the organization: a table from 768px, a list on a phone. */
export function MembersList({
  members,
  sort,
  onSortChange,
  viewer,
  actions,
  loading,
}: {
  members: readonly MemberRow[];
  sort: NonNullable<MembersSearch["sort"]> | "role";
  onSortChange: (sort: MembersSearch["sort"]) => void;
  viewer: Viewer;
  actions: MemberActions;
  loading: boolean;
}) {
  return (
    <DataTable
      label="Members"
      columns={columns(viewer, actions)}
      rows={members}
      rowKey={(member) => member.id}
      // The API orders one way for each: names and roles from the top, the newest member first.
      sort={{ key: sort, direction: sort === "name" ? "asc" : "desc" }}
      onSortChange={(next) => {
        onSortChange(next.key === "name" || next.key === "joined" ? next.key : undefined);
      }}
      loading={loading ? 6 : undefined}
      phone={(member) => (
        <ListRow
          key={member.id}
          lead={<Person member={member} />}
          title={<Name member={member} viewer={viewer} />}
          description={phoneLine(member)}
          end={<Menu member={member} viewer={viewer} actions={actions} phone />}
        />
      )}
    />
  );
}
