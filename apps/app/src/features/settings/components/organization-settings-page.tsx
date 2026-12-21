import { useState } from "react";
import { LogOut } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";

import { ConfirmDialog } from "#app/components/confirm-dialog";
import { CopyField } from "#app/components/copy-field";
import { useAppForm } from "#app/components/form/use-app-form";
import { PageHeader } from "#app/components/page-header";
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
          <SectionHint>
            {canEdit ? "Members see the new name right away." : "Only owners and admins can change these."}
          </SectionHint>
          {canEdit ? (
            <form.AppForm>
              <form.Subscribe selector={(state) => state.isDirty}>
                {(isDirty) => (
                  <form.SubmitButton disabled={!isDirty} pendingLabel="Saving...">
                    Save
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
        <dl className="grid gap-2 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Name</dt>
            <dd className="font-medium">{name}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Slug</dt>
            <dd className="font-mono">{slug}</dd>
          </div>
        </dl>
      )}
      <CopyField id="organization-id" label="Organization ID" value={id} />
    </SettingsSection>
  );
}

function MembershipSection() {
  const { name, role } = useActiveOrg();
  const leave = useLeaveOrganization();
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <SettingsSection
        title="Your membership"
        description="Your role decides what you can change here."
        footer={
          <>
            <SectionHint>
              You are <Badge variant="secondary">{ROLE_LABELS[role]}</Badge> in {name}.
            </SectionHint>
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
          </>
        }
      />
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
        description="Removes the organization with its videos, live streams, API keys and webhooks after 30 days."
        footer={
          <>
            <SectionHint>Only owners can delete an organization.</SectionHint>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setOpen(true);
              }}
            >
              Delete organization
            </Button>
          </>
        }
      />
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
export function OrganizationSettingsPage({ twoFactorEnabled = false }: { twoFactorEnabled?: boolean }) {
  const { id, organizations, role } = useActiveOrg();
  const canManage = useCanManage();
  const active = organizations.find((organization) => organization.id === id);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <PageHeader title="Organization settings" description="Settings for everyone in this organization." />
      <GeneralSection
        key={`${active?.name ?? ""}:${active?.slug ?? ""}`}
        name={active?.name ?? ""}
        slug={active?.slug ?? ""}
        canEdit={canManage}
      />
      {canManage ? <RequireTwoFactorSection twoFactorEnabled={twoFactorEnabled} /> : null}
      {canManage ? <EmailDomainsSection /> : null}
      <MembershipSection />
      {role === "owner" ? <DeleteOrganizationSection /> : null}
    </div>
  );
}
