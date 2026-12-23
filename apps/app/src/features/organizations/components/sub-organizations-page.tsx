import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { Building02, Plus } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import type { ChildOrganization } from "#app/features/organizations/api/sub-organizations";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { EmptyState } from "#app/components/empty-state";
import { ErrorState } from "#app/components/error-state";
import { PageHeader } from "#app/components/page-header";
import { RestrictedState } from "#app/components/restricted-state";
import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import {
  childOrganizationsQueryOptions,
  useCreateChildOrganization,
  useDeleteChildOrganization,
  useRenameChildOrganization,
} from "#app/features/organizations/api/sub-organizations";
import { ChildOrganizationDialog } from "#app/features/organizations/components/child-organization-dialog";
import { ChildOrganizationList } from "#app/features/organizations/components/child-organization-list";
import { useActiveOrg, useCanManage } from "#app/features/organizations/hooks/use-active-org";
import { failureToast } from "#app/lib/error-notice";

function Description() {
  return (
    <>
      <span className="max-md:hidden">
        Separate organizations for teams or clients, each with its own library, members and keys. Your owners and admins
        manage all of them.
      </span>
      <span className="md:hidden">Each has its own library, members and keys.</span>
    </>
  );
}

function losses(child: ChildOrganization): string {
  const members = child.memberCount === 1 ? "member loses" : "members lose";
  const videos = child.videoCount === 1 ? "video stops" : "videos stop";
  return `Its ${child.memberCount.toLocaleString("en-US")} ${members} access at once and its ${child.videoCount.toLocaleString("en-US")} ${videos} playing. After 30 days everything in it is gone for good.`;
}

/** Makes an organization the active one and goes to its home. */
function useOpenOrganization() {
  const router = useRouter();
  return async (id: string) => {
    const result = await switchOrganization(id);
    if (!result.ok) {
      failureToast("Could not switch organization", result.message);
      return;
    }
    await router.invalidate();
    router.history.push("/home");
  };
}

/** A child cannot have children; say so and offer the way up. */
function IsChild({ parent }: { parent: { id: string; name: string } }) {
  const { name, organizations } = useActiveOrg();
  const open = useOpenOrganization();
  const canOpenParent = organizations.some((organization) => organization.id === parent.id);
  return (
    <>
      <PageHeader title="Child organizations" description={<Description />} />
      <EmptyState
        icon={Building02}
        title={`${name} is a child organization itself`}
        description={`Child organizations go one level deep. Make new ones in ${parent.name}.`}
      >
        {canOpenParent ? (
          <Button
            variant="outline"
            onClick={() => {
              void open(parent.id);
            }}
          >
            Open {parent.name}
          </Button>
        ) : null}
      </EmptyState>
    </>
  );
}

function Children() {
  const { id: orgId, name } = useActiveOrg();
  const open = useOpenOrganization();
  const children = useQuery(childOrganizationsQueryOptions(orgId));
  const create = useCreateChildOrganization();
  const rename = useRenameChildOrganization();
  const remove = useDeleteChildOrganization();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ChildOrganization | null>(null);
  const [deleting, setDeleting] = useState<ChildOrganization | null>(null);
  const items = children.data ?? [];
  const none = children.data !== undefined && items.length === 0;

  const newButton = (
    <Button
      onClick={() => {
        setCreating(true);
      }}
    >
      <Plus />
      New organization
    </Button>
  );

  function body() {
    if (children.isError && !children.data) {
      return (
        <ErrorState
          title="The child organizations could not be loaded"
          error={children.error}
          onRetry={() => {
            void children.refetch();
          }}
        />
      );
    }
    if (none) {
      return (
        <EmptyState
          icon={Building02}
          title="No child organizations yet"
          description={`Make one for each team or client that needs its own library. An API key of ${name} can work in them with the Vidcastx-Organization header.`}
        >
          {newButton}
        </EmptyState>
      );
    }
    return (
      <ChildOrganizationList
        items={items}
        loading={children.isPending ? 4 : undefined}
        onOpen={(child) => {
          void open(child.id);
        }}
        onRename={setRenaming}
        onDelete={setDeleting}
      />
    );
  }

  return (
    <>
      <PageHeader title="Child organizations" description={<Description />} actions={none ? undefined : newButton} />
      {body()}

      <ChildOrganizationDialog
        open={creating}
        onOpenChange={setCreating}
        onSave={(value) => create.mutateAsync(value)}
        parentName={name}
      />
      <ChildOrganizationDialog
        open={renaming !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRenaming(null);
        }}
        renaming={renaming?.name ?? ""}
        onSave={(value) => rename.mutateAsync({ id: renaming?.id ?? "", name: value })}
        parentName={name}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? "this organization"}?`}
        description={deleting ? losses(deleting) : ""}
        confirmLabel="Delete organization"
        destructive
        pending={remove.isPending}
        onConfirm={() => {
          if (!deleting) return;
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null);
            },
          });
        }}
      />
    </>
  );
}

/**
 * Child organizations of the active one (MKT-21): each has its own library, members and keys, and
 * this organization's owners and admins act in it as admins.
 */
export function SubOrganizationsPage() {
  const { id: orgId, organizations } = useActiveOrg();
  const canManage = useCanManage();
  const parent = organizations.find((organization) => organization.id === orgId)?.parent ?? null;

  function content() {
    if (!canManage) {
      return (
        <>
          <PageHeader title="Child organizations" description={<Description />} />
          <RestrictedState what="child organizations" need="if you need one" />
        </>
      );
    }
    return parent === null ? <Children /> : <IsChild parent={parent} />;
  }

  return <div className="flex w-full flex-col gap-4 md:gap-5">{content()}</div>;
}
