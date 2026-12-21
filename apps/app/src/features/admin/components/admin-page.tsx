import { useState } from "react";
import type { ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Globe, MoreHorizontal, TriangleAlert } from "lucide-react";

import { Badge } from "@vidcastx/ui/components/badge";
import { Button } from "@vidcastx/ui/components/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@vidcastx/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { Input } from "@vidcastx/ui/components/input";
import { Skeleton } from "@vidcastx/ui/components/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@vidcastx/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@vidcastx/ui/components/tabs";

import type { AdminOrganization, AdminUser } from "#app/features/admin/api/admin-api";
import { ConfirmDialog } from "#app/components/confirm-dialog";
import { DialogIconHeader } from "#app/components/dialog-parts";
import { ErrorState } from "#app/components/error-state";
import { LocalDate } from "#app/components/local-date";
import { PageHeader } from "#app/components/page-header";
import {
  ADMIN_PAGE_SIZE,
  adminDomainsQueryOptions,
  adminOrganizationDomainsQueryOptions,
  adminOrganizationsQueryOptions,
  adminStatsQueryOptions,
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
      className="sm:max-w-xs sm:self-end"
    />
  );
}

/** The … menu at the end of a row. */
function RowMenu({ name, children }: { name: string; children: ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={`Actions for ${name}`} />}>
        <MoreHorizontal />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserStatus({ user }: { user: AdminUser }) {
  if (user.deletedAt) return <Badge variant="destructive">Deleted</Badge>;
  if (user.banned) return <Badge variant="warning">Suspended</Badge>;
  return user.emailVerified ? <Badge variant="success">Active</Badge> : <Badge variant="outline">Unverified</Badge>;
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
                      <RowMenu name={user.email}>
                        {user.banned ? (
                          <DropdownMenuItem
                            onClick={() => {
                              unsuspend.mutate(user.id);
                            }}
                          >
                            Restore
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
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
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          variant="destructive"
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
                        </DropdownMenuItem>
                      </RowMenu>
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
              <li key={domain.id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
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
  if (organization.deletedAt) return <Badge variant="outline">Deleted</Badge>;
  if (organization.suspended) return <Badge variant="warning">Suspended</Badge>;
  return <Badge variant="success">Active</Badge>;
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
                      <RowMenu name={organization.name}>
                        <DropdownMenuItem
                          onClick={() => {
                            setDomainsOf(organization);
                          }}
                        >
                          Domains
                        </DropdownMenuItem>
                        {organization.suspended ? (
                          <DropdownMenuItem
                            onClick={() => {
                              unsuspend.mutate(organization.id);
                            }}
                          >
                            Restore
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem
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
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          variant="destructive"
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
                        </DropdownMenuItem>
                      </RowMenu>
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

function DomainsTab() {
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const searched = useDebouncedValue(search, 300);
  const domains = useQuery({
    ...adminDomainsQueryOptions({ search: searched, offset }),
    placeholderData: keepPreviousData,
  });
  const verify = useVerifyDomainForOrganization();

  return (
    <div className="flex flex-col gap-4">
      <SearchBox
        id="admin-domain-search"
        label="Search domains"
        value={search}
        onChange={(value) => {
          setSearch(value);
          setOffset(0);
        }}
      />
      {domains.isPending ? <Skeleton className="h-40 w-full" /> : null}
      {domains.isError ? (
        <ErrorState
          title="Could not load the domains"
          error={domains.error}
          onRetry={() => {
            void domains.refetch();
          }}
        />
      ) : null}
      {domains.data ? (
        <div className="bg-card overflow-hidden rounded-xl border shadow-xs">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <TableHead>Domain</TableHead>
                <TableHead>Organization</TableHead>
                <TableHead className="w-28">Status</TableHead>
                <TableHead className="w-0">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {domains.data.domains.map((domain) => (
                <TableRow key={domain.id}>
                  <TableCell className="font-medium">{domain.domain}</TableCell>
                  <TableCell>{domain.organization.name}</TableCell>
                  <TableCell>
                    <Badge variant={domain.verified ? "success" : "outline"}>
                      {domain.verified ? "Verified" : "Pending"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    {domain.verified ? null : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={verify.isPending}
                        onClick={() => {
                          verify.mutate({ organizationId: domain.organization.id, domainId: domain.id });
                        }}
                      >
                        Verify {domain.domain}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {domains.data ? <Pager offset={offset} total={domains.data.total} onChange={setOffset} /> : null}
    </div>
  );
}

function Totals() {
  const stats = useQuery(adminStatsQueryOptions());
  if (stats.isError) {
    return (
      <ErrorState
        title="Could not load the totals"
        error={stats.error}
        onRetry={() => {
          void stats.refetch();
        }}
      />
    );
  }
  if (!stats.data) return <Skeleton className="h-22 w-full" />;
  const tiles = [
    { label: "Accounts", value: stats.data.accounts.toLocaleString("en-US") },
    { label: "Organizations", value: stats.data.organizations.toLocaleString("en-US") },
    { label: "Videos", value: stats.data.videos.toLocaleString("en-US") },
    { label: "Storage", value: formatBytes(stats.data.storageBytes) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="bg-card rounded-xl border p-4 shadow-xs">
          <dt className="text-muted-foreground text-sm">{tile.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{tile.value}</dd>
        </div>
      ))}
    </dl>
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
      <Totals />
      <Tabs defaultValue="organizations">
        <TabsList>
          <TabsTrigger value="organizations">Organizations</TabsTrigger>
          <TabsTrigger value="users">Accounts</TabsTrigger>
          <TabsTrigger value="domains">Domains</TabsTrigger>
        </TabsList>
        <TabsContent value="users" className="pt-4">
          <UsersTab onConfirm={setPending} />
        </TabsContent>
        <TabsContent value="organizations" className="pt-4">
          <OrganizationsTab onConfirm={setPending} />
        </TabsContent>
        <TabsContent value="domains" className="pt-4">
          <DomainsTab />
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
