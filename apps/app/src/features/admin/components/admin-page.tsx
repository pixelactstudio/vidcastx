import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Globe, ArrowLeft, TriangleAlert } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@vidcastx/ui/components/dialog";
import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { AdminOrganization, AdminUser } from "#app/features/admin/api/admin-api";
import { DialogIconHeader } from "#app/components/dialog-parts";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import {
  ADMIN_PAGE_SIZE,
  adminOrganizationDomainsQueryOptions,
  adminOrganizationsQueryOptions,
  adminUsersQueryOptions,
  useDeleteOrganization,
  useDeleteUser,
  useSuspendOrganization,
  useSuspendUser,
  useUnsuspendOrganization,
  useUnsuspendUser,
  useVerifyDomainForOrganization,
} from "#app/features/admin/api/admin-api";
import { formatBytes } from "#app/lib/format";
import { useDebouncedValue } from "#app/lib/use-debounced-value";

/** An action waiting for the administrator to confirm it. */
interface PendingAction {
  title: string;
  description: string;
  confirmLabel: string;
  run: () => Promise<unknown>;
}

function Pager({ offset, total, onChange }: { offset: number; total: number; onChange: (offset: number) => void }) {
  if (total <= ADMIN_PAGE_SIZE) return null;
  const last = Math.min(offset + ADMIN_PAGE_SIZE, total);
  return (
    <div className="flex items-center justify-between gap-3">
      <p className="text-muted-foreground text-sm">
        {offset + 1}–{last} of {total}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={offset === 0}
          onClick={() => {
            onChange(Math.max(0, offset - ADMIN_PAGE_SIZE));
          }}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={last >= total}
          onClick={() => {
            onChange(offset + ADMIN_PAGE_SIZE);
          }}
        >
          Next
        </Button>
      </div>
    </div>
  );
}

function SearchBox({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Input
      id={id}
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      className="sm:max-w-xs"
    />
  );
}

function UserStatus({ user }: { user: AdminUser }) {
  if (user.deletedAt) return <Badge variant="destructive">Deleted</Badge>;
  if (user.banned) return <Badge variant="destructive">Suspended</Badge>;
  return user.emailVerified ? <Badge variant="secondary">Active</Badge> : <Badge variant="outline">Unverified</Badge>;
}

function UsersTab({ onConfirm }: { onConfirm: (action: PendingAction) => void }) {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const searched = useDebouncedValue(search, 300);
  const users = useQuery({
    ...adminUsersQueryOptions({ search: searched, offset }),
    placeholderData: keepPreviousData,
  });
  const suspend = useSuspendUser();
  const unsuspend = useUnsuspendUser();
  const remove = useDeleteUser();

  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        id="admin-user-search"
        label="Search accounts"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setOffset(0);
        }}
      />
      {users.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {users.isError ? (
        <ErrorState
          title="Could not load the accounts"
          error={users.error}
          onRetry={() => {
            void users.refetch();
          }}
        />
      ) : null}
      {users.data ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="hidden w-32 md:table-cell">Organizations</TableHead>
                <TableHead className="hidden w-36 md:table-cell">Joined</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {users.data.users.map((user) => (
                <TableRow key={user.id}>
                  <TableCell>
                    <p className="font-medium">
                      {user.name}
                      {user.instanceAdmin ? <span className="text-muted-foreground font-normal"> (admin)</span> : null}
                    </p>
                    <p className="text-muted-foreground text-sm">{user.email}</p>
                  </TableCell>
                  <TableCell>
                    <UserStatus user={user} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{user.organizationCount}</TableCell>
                  <TableCell className="text-muted-foreground hidden md:table-cell">
                    <LocalDate value={user.createdAt} />
                  </TableCell>
                  <TableCell>
                    {user.deletedAt ? null : (
                      <div className="flex justify-end gap-1">
                        {user.banned ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              unsuspend.mutate(user.id);
                            }}
                          >
                            Restore
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              onConfirm({
                                title: `Suspend ${user.email}?`,
                                description:
                                  "They are signed out everywhere and cannot sign in until you restore them.",
                                confirmLabel: "Suspend account",
                                run: () => suspend.mutateAsync(user.id),
                              });
                            }}
                          >
                            Suspend
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            onConfirm({
                              title: `Delete ${user.email}?`,
                              description:
                                "They are signed out and the account is removed after 30 days. Organizations they alone own must get another owner first.",
                              confirmLabel: "Delete account",
                              run: () => remove.mutateAsync(user.id),
                            });
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {users.data ? <Pager offset={offset} total={users.data.total} onChange={setOffset} /> : null}
    </div>
  );
}

function OrganizationDomainsDialog({
  organization,
  onOpenChange,
}: {
  organization: AdminOrganization | null;
  onOpenChange: (open: boolean) => void;
}) {
  const domains = useQuery({
    ...adminOrganizationDomainsQueryOptions(organization?.id ?? ""),
    enabled: organization !== null,
  });
  const verify = useVerifyDomainForOrganization();

  return (
    <Dialog open={organization !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogIconHeader icon={Globe}>
          <DialogTitle>Email domains of {organization?.name ?? ""}</DialogTitle>
          <DialogDescription>
            Verify a domain here when its owner cannot add the DNS record. People who sign up with a verified address at
            it join the organization.
          </DialogDescription>
        </DialogIconHeader>
        {domains.isPending ? <Skeleton className="h-16 w-full" /> : null}
        {domains.data?.length === 0 ? <p className="text-muted-foreground text-sm">No domains yet.</p> : null}
        {domains.data && domains.data.length > 0 ? (
          <ul className="flex flex-col gap-2" aria-label="Domains">
            {domains.data.map((domain) => (
              <li key={domain.id} className="flex items-center justify-between gap-2 border p-2 rounded-lg">
                <span className="truncate text-sm">{domain.domain}</span>
                {domain.verified ? (
                  <Badge>Verified</Badge>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={verify.isPending || !organization}
                    onClick={() => {
                      if (organization) verify.mutate({ organizationId: organization.id, domainId: domain.id });
                    }}
                  >
                    Verify {domain.domain}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function OrganizationStatus({ organization }: { organization: AdminOrganization }) {
  if (organization.deletedAt) return <Badge variant="destructive">Deleted</Badge>;
  if (organization.suspended) return <Badge variant="destructive">Suspended</Badge>;
  return <Badge variant="secondary">Active</Badge>;
}

function OrganizationsTab({ onConfirm }: { onConfirm: (action: PendingAction) => void }) {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [domainsOf, setDomainsOf] = useState<AdminOrganization | null>(null);
  const searched = useDebouncedValue(search, 300);
  const organizations = useQuery({
    ...adminOrganizationsQueryOptions({ search: searched, offset }),
    placeholderData: keepPreviousData,
  });
  const suspend = useSuspendOrganization();
  const unsuspend = useUnsuspendOrganization();
  const remove = useDeleteOrganization();

  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        id="admin-organization-search"
        label="Search organizations"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setOffset(0);
        }}
      />
      {organizations.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {organizations.isError ? (
        <ErrorState
          title="Could not load the organizations"
          error={organizations.error}
          onRetry={() => {
            void organizations.refetch();
          }}
        />
      ) : null}
      {organizations.data ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Organization</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="hidden w-24 md:table-cell">Members</TableHead>
                <TableHead className="hidden w-24 md:table-cell">Videos</TableHead>
                <TableHead className="w-28">Storage</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {organizations.data.organizations.map((organization) => (
                <TableRow key={organization.id}>
                  <TableCell>
                    <p className="font-medium">{organization.name}</p>
                    <p className="text-muted-foreground text-sm">
                      {organization.slug}
                      {organization.parent ? ` · in ${organization.parent.name}` : ""}
                    </p>
                  </TableCell>
                  <TableCell>
                    <OrganizationStatus organization={organization} />
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{organization.memberCount}</TableCell>
                  <TableCell className="hidden md:table-cell">{organization.videoCount}</TableCell>
                  <TableCell>{formatBytes(organization.storageBytes)}</TableCell>
                  <TableCell>
                    {organization.deletedAt ? null : (
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setDomainsOf(organization);
                          }}
                        >
                          Domains
                        </Button>
                        {organization.suspended ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              unsuspend.mutate(organization.id);
                            }}
                          >
                            Restore
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              onConfirm({
                                title: `Suspend ${organization.name}?`,
                                description:
                                  "Its members and API keys are refused and its videos stop playing until you restore it.",
                                confirmLabel: "Suspend organization",
                                run: () => suspend.mutateAsync(organization.id),
                              });
                            }}
                          >
                            Suspend
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            onConfirm({
                              title: `Delete ${organization.name}?`,
                              description:
                                "Everyone loses access at once, and its videos are removed for good after 30 days.",
                              confirmLabel: "Delete organization",
                              run: () => remove.mutateAsync(organization.id),
                            });
                          }}
                        >
                          Delete
                        </Button>
                      </div>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {organizations.data ? <Pager offset={offset} total={organizations.data.total} onChange={setOffset} /> : null}
      <OrganizationDomainsDialog
        organization={domainsOf}
        onOpenChange={(open) => {
          if (!open) setDomainsOf(null);
        }}
      />
    </div>
  );
}

/** The instance administrator's area: every account and organization on this server (DATA-20). */
export function AdminPage() {
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [running, setRunning] = useState(false);

  async function confirm(action: PendingAction) {
    setRunning(true);
    try {
      await action.run();
      setPending(null);
    } catch (error) {
      // The mutation already logged it and showed a toast; keep the dialog so it can be retried.
      console.error("admin action failed", error);
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 p-4 sm:p-8">
      <Button variant="ghost" size="sm" className="self-start" render={<Link to="/home" />}>
        <ArrowLeft />
        Back to the app
      </Button>
      <PageHeader
        title="Instance administration"
        description="Every account and organization on this server. Only the addresses in INSTANCE_ADMIN_EMAILS see this."
      />
      <Tabs defaultValue="users">
        <TabsList>
          <TabsTrigger value="users">Accounts</TabsTrigger>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
        </TabsList>
        <TabsContent value="users" className="pt-4">
          <UsersTab onConfirm={setPending} />
        </TabsContent>
        <TabsContent value="organizations" className="pt-4">
          <OrganizationsTab onConfirm={setPending} />
        </TabsContent>
      </Tabs>
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        icon={TriangleAlert}
        title={pending?.title ?? ""}
        description={pending?.description ?? ""}
        confirmLabel={pending?.confirmLabel ?? "Confirm"}
        destructive
        pending={running}
        onConfirm={() => {
          if (pending) void confirm(pending);
        }}
      />
    </div>
  );
}
