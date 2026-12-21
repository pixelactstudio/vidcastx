import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { LogOut, Trash2 } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import type { OrgRole } from "#app/lib/permissions";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { useAppForm } from "#app/components/form/use-app-form";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import { membersQueryOptions } from "#app/features/members";
import { useActiveOrg, useCanManage } from "#app/features/organizations";
import {
  useDeleteOrganization,
  useLeaveOrganization,
  useUpdateOrganization,
} from "#app/features/settings/api/organization-mutations";
import {
  EmailDomainsSection,
  RequireTwoFactorSection,
} from "#app/features/settings/components/organization-access-sections";
import { SectionHint, SettingsSection } from "#app/features/settings/components/settings-section";
import { TypeToConfirmDialog } from "#app/features/settings/components/type-to-confirm-dialog";
import { OrganizationSchema } from "#app/features/settings/validator/settings-schema";
import { initialsOf } from "#app/lib/initials";

const ROLE_LABELS = { owner: "Owner", admin: "Admin", member: "Member", viewer: "Viewer" } as const;

function GeneralSection({ name, slug, canEdit }: { name: string; slug: string; canEdit: boolean }) {
  const { id } = useActiveOrg();
  const update = useUpdateOrganization();
  const form = useAppForm({
    defaultValues: { name, slug },
    validators: { onSubmit: OrganizationSchema },
    onSubmit: async ({ value, formApi }) => {
      const next = { name: value.name.trim(), slug: value.slug.trim() };
      try {
        await update.mutateAsync(next);
        formApi.reset(next);
      } catch (error) {
        // The mutation already logged it and showed a toast (a slug in use, usually).
        console.error("organization save failed", error);
      }
    },
  });

  return (
    <SettingsSection
      title="General"
      description="The organization's name and the short, unique slug that identifies it."
      onSubmit={
        canEdit
          ? () => {
              void form.handleSubmit();
            }
          : undefined
      }
      footer={
        <>
          {canEdit ? <span /> : <SectionHint>Only owners and admins can change these.</SectionHint>}
          {canEdit ? (
            <form.AppForm>
              <form.Subscribe selector={(state) => state.isDirty}>
                {(isDirty) => (
                  <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                    Save changes
                  </form.SubmitButton>
                )}
              </form.Subscribe>
            </form.AppForm>
          ) : null}
        </>
      }
    >
      {canEdit ? (
        <>
          <form.AppField name="name">{(field) => <field.TextField label="Organization name" />}</form.AppField>
          <form.AppField name="slug">
            {(field) => (
              <field.TextField
                label="Slug"
                description="Lowercase letters, digits and dashes, unique across this install."
              />
            )}
          </form.AppField>
        </>
      ) : (
        <dl className="divide-y text-sm">
          <div className="flex justify-between gap-3 pb-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{name}</dd>
          </div>
          <div className="flex justify-between gap-3 py-3">
            <dt className="text-muted-foreground">Slug</dt>
            <dd className="font-mono">{slug}</dd>
          </div>
        </dl>
      )}
      <CopyField id="organization-id" label="Organization ID" value={id} />
    </SettingsSection>
  );
}

/** The signed-in person, as the membership card shows them. */
export interface SettingsUser {
  id: string;
  name: string;
  email: string;
  image?: string | null | undefined;
}

/** What the role means for this person, and whether they can leave. */
function membershipHint(role: OrgRole, owners: number | undefined): string {
  if (role === "owner") {
    if (owners === undefined) return "The last owner can't leave.";
    return owners > 1
      ? `You are one of ${String(owners)} owners, so you can leave. The last owner can't.`
      : "You are the only owner. Make someone else an owner before you leave.";
  }
  if (role === "admin") return "Admins manage members, keys, webhooks and settings.";
  return role === "viewer"
    ? "Viewers watch and browse videos in the folders they can see. Ask an owner or admin for more access."
    : "Members upload and edit videos in the folders they can see. Ask an owner or admin for more access.";
}

function MembershipSection({ user }: { user: SettingsUser }) {
  const { id: orgId, name, role } = useActiveOrg();
  const members = useQuery(membersQueryOptions(orgId));
  const leave = useLeaveOrganization();
  const [confirming, setConfirming] = useState(false);
  const joinedAt = members.data?.find((member) => member.userId === user.id)?.createdAt;
  const owners = members.data?.filter((member) => member.role === "owner").length;

  return (
    <>
      <SettingsSection title="Your membership" description="Your role decides what you can change here.">
        <div className="flex flex-wrap items-center gap-3">
          <Avatar className="size-10">
            {user.image ? <AvatarImage src={user.image} alt="" /> : null}
            <AvatarFallback className="text-sm">{initialsOf(user.name || user.email)}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-medium">{user.name}</p>
            <p className="text-muted-foreground truncate">
              {user.email}
              {joinedAt ? (
                <>
                  {" · joined "}
                  <LocalDate value={joinedAt} />
                </>
              ) : null}
            </p>
          </div>
          <Badge variant={role === "owner" ? "default" : "secondary"}>{ROLE_LABELS[role]}</Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setConfirming(true);
            }}
          >
            <LogOut />
            Leave organization
          </Button>
        </div>
        <SectionHint>{membershipHint(role, owners)}</SectionHint>
      </SettingsSection>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        icon={LogOut}
        title={`Leave ${name}?`}
        description="You lose access to its videos, live streams and keys until someone invites you again. The only owner cannot leave."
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

function DeleteOrganizationSection() {
  const { name } = useActiveOrg();
  const remove = useDeleteOrganization();
  const [open, setOpen] = useState(false);

  return (
    <>
      <SettingsSection
        danger
        title="Delete organization"
        description="Every member loses access at once, and everything in it is removed for good after 30 days."
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-medium">Delete {name}</p>
            <p className="text-muted-foreground">
              Removes its videos, live streams, API keys and webhooks after 30 days. Only owners can do this.
            </p>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => {
              setOpen(true);
            }}
          >
            <Trash2 />
            Delete organization
          </Button>
        </div>
      </SettingsSection>
      <TypeToConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={`Delete ${name}?`}
        description="Every member loses access at once, and everything in it is removed for good after 30 days."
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

/**
 * The active organization's settings: its name and slug, two-factor and email domains (managers),
 * leaving it, and (for owners) deleting it.
 */
export function OrganizationSettingsPage({
  user,
  twoFactorEnabled = false,
}: {
  user: SettingsUser;
  twoFactorEnabled?: boolean;
}) {
  const { id, name, organizations, role } = useActiveOrg();
  const canManage = useCanManage();
  const active = organizations.find((organization) => organization.id === id);

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-8">
      <PageHeader
        title="Organization"
        description={`Settings for everyone in ${name}. Your role decides what you can change here.`}
      />
      <GeneralSection
        key={`${active?.name ?? ""}:${active?.slug ?? ""}`}
        name={active?.name ?? ""}
        slug={active?.slug ?? ""}
        canEdit={canManage}
      />
      <MembershipSection user={user} />
      {canManage ? <EmailDomainsSection /> : null}
      {canManage ? <RequireTwoFactorSection twoFactorEnabled={twoFactorEnabled} /> : null}
      {role === "owner" ? <DeleteOrganizationSection /> : null}
    </div>
  );
}
