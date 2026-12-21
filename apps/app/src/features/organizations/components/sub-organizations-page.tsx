import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { ArrowUpRight, Building2, Layers, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";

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
import { useActiveOrg, useCanManage } from "#app/features/organizations/hooks/use-active-org";
import { formatBytes } from "#app/lib/format";
import { initialsOf } from "#app/lib/initials";

function ChildRow({
  child,
  onOpen,
  onRename,
  onDelete,
}: {
  child: ChildOrganization;
  onOpen: () => void;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <TableRow>
      <TableCell>
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="bg-brand-subtle text-brand-secondary flex size-8 shrink-0 items-center justify-center rounded-md border text-xs font-semibold"
          >
            {initialsOf(child.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">{child.name}</p>
            <p className="text-muted-foreground truncate font-mono text-xs">{child.slug}</p>
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden tabular-nums sm:table-cell">{child.memberCount}</TableCell>
      <TableCell className="hidden tabular-nums sm:table-cell">{child.videoCount}</TableCell>
      <TableCell className="hidden tabular-nums md:table-cell">
        {child.storageBytes === null ? "—" : formatBytes(child.storageBytes)}
      </TableCell>
      <TableCell>
        {child.suspended ? <Badge variant="warning">Suspended</Badge> : <Badge variant="success">Active</Badge>}
      </TableCell>
      <TableCell>
        <div className="flex justify-end gap-1">
          <Button variant="ghost" size="sm" onClick={onOpen}>
            Switch
            <ArrowUpRight />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${child.name}`} />}
            >
              <MoreHorizontal />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-40">
              <DropdownMenuItem onClick={onRename}>
                <Pencil />
                Rename
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </TableCell>
    </TableRow>
  );
}

function ChildrenTable({
  items,
  onOpen,
  onRename,
  onDelete,
}: {
  items: ChildOrganization[];
  onOpen: (child: ChildOrganization) => void;
  onRename: (child: ChildOrganization) => void;
  onDelete: (child: ChildOrganization) => void;
}) {
  return (
    <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Organization</TableHead>
            <TableHead className="hidden w-28 sm:table-cell">Members</TableHead>
            <TableHead className="hidden w-28 sm:table-cell">Videos</TableHead>
            <TableHead className="hidden w-28 md:table-cell">Storage</TableHead>
            <TableHead className="w-28">Status</TableHead>
            <TableHead className="w-0">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((child) => (
            <ChildRow
              key={child.id}
              child={child}
              onOpen={() => {
                onOpen(child);
              }}
              onRename={() => {
                onRename(child);
              }}
              onDelete={() => {
                onDelete(child);
              }}
            />
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Child organizations of the active one (MKT-21): each has its own library, members and keys, and
 * this organization's owners and admins act in it as admins.
 */
export function SubOrganizationsPage() {
  const router = useRouter();
  const { id: orgId, name, organizations } = useActiveOrg();
  const canManage = useCanManage();
  const parentName = organizations.find((organization) => organization.id === orgId)?.parentName ?? null;
  const nested = parentName !== null;
  const parent = organizations.find((organization) => organization.name === parentName);
  const children = useQuery({ ...childOrganizationsQueryOptions(orgId), enabled: canManage && !nested });
  const create = useCreateChildOrganization();
  const rename = useRenameChildOrganization();
  const remove = useDeleteChildOrganization();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ChildOrganization | null>(null);
  const [deleting, setDeleting] = useState<ChildOrganization | null>(null);

  async function open(child: { id: string }) {
    const result = await switchOrganization(child.id);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    await router.invalidate();
    router.history.push("/home");
  }

  if (!canManage) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Child organizations" />
        <RestrictedState what="child organizations" />
      </div>
    );
  }

  if (nested) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Child organizations" />
        <EmptyState
          icon={Building2}
          title="This is already a child organization"
          description="Child organizations go one level deep. Create new ones from the parent organization."
          action={
            parent ? (
              <Button
                variant="outline"
                onClick={() => {
                  void open(parent);
                }}
              >
                Open {parent.name}
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeader
        title="Child organizations"
        description="Separate organizations for clients or teams. Your owners and admins manage each of them."
        actions={
          <Button
            onClick={() => {
              setCreating(true);
            }}
          >
            <Plus />
            Create child organization
          </Button>
        }
      />
      {children.isPending ? <Skeleton className="h-32 w-full" /> : null}
      {children.isError ? (
        <ErrorState
          title="Could not load the child organizations"
          error={children.error}
          onRetry={() => {
            void children.refetch();
          }}
        />
      ) : null}
      {children.data?.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No child organizations yet"
          description="Create one for each client or team that needs its own library. An API key of this organization reaches them with the Vidcastx-Organization header."
          action={
            <Button
              onClick={() => {
                setCreating(true);
              }}
            >
              <Plus />
              Create a child organization
            </Button>
          }
        />
      ) : null}
      {children.data && children.data.length > 0 ? (
        <ChildrenTable
          items={children.data}
          onOpen={(child) => {
            void open(child);
          }}
          onRename={setRenaming}
          onDelete={setDeleting}
        />
      ) : null}
      {children.data && children.data.length > 0 ? (
        <p className="bg-secondary text-muted-foreground flex items-center gap-2 rounded-lg border p-3 text-sm">
          <Layers aria-hidden className="size-4 shrink-0" />
          Child organizations go one level deep. Each has its own videos, keys, webhooks and settings; {name}&apos;s
          owners and admins manage them all.
        </p>
      ) : null}

      <ChildOrganizationDialog open={creating} onOpenChange={setCreating} onSave={(name) => create.mutateAsync(name)} />
      <ChildOrganizationDialog
        open={renaming !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setRenaming(null);
        }}
        renaming={renaming?.name ?? ""}
        onSave={(name) => rename.mutateAsync({ id: renaming?.id ?? "", name })}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDeleting(null);
        }}
        title={`Delete ${deleting?.name ?? "this organization"}?`}
        description="Its members lose access at once, its videos stop playing, and everything in it is removed for good after 30 days."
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
    </div>
  );
}
