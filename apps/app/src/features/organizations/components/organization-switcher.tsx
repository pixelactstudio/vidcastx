import { useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { Check, ChevronSelectorVertical, Plus } from "@untitledui/icons";

import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@vidcastx/ui/components/command";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@vidcastx/ui/components/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@vidcastx/ui/components/popover";
import { cn } from "@vidcastx/ui/lib/utils";

import { switchOrganization } from "#app/features/organizations/api/organization-actions";
import { useActiveOrg } from "#app/features/organizations/hooks/use-active-org";
import { failureToast } from "#app/lib/error-notice";
import { useIsPhone } from "#app/lib/use-media-query";

/** From this many organizations on, the menu has a search field. */
const SEARCH_FROM = 8;

function Initial({ name, active }: { name: string; active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-sm text-xs font-semibold uppercase",
        active ? "bg-primary-solid text-white" : "bg-muted text-secondary-foreground",
      )}
    >
      {name.trim().charAt(0)}
    </span>
  );
}

/** The organization you are in, and the way to the others. On the rail it is the initial alone. */
export function OrganizationSwitcher({ rail = false }: { rail?: boolean }) {
  const router = useRouter();
  const active = useActiveOrg();
  const [open, setOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const searchable = active.organizations.length >= SEARCH_FROM;
  const phone = useIsPhone();
  const role = active.viaParent ? `${active.role}, through the parent` : active.role;

  async function choose(organizationId: string) {
    setOpen(false);
    if (organizationId === active.id) return;
    setSwitching(true);
    const result = await switchOrganization(organizationId);
    setSwitching(false);
    if (!result.ok) {
      failureToast("Could not switch organization", result.message);
      return;
    }
    await router.invalidate();
    router.history.push("/home");
  }

  const triggerLabel = `Organization: ${active.name}`;
  const triggerClass = cn(
    "bg-raised border-border hover:bg-accent focus-visible:ring-sidebar-ring data-popup-open:bg-muted flex h-10 items-center gap-2 rounded-md border p-2 text-left shadow-xs outline-none focus-visible:ring-2 disabled:opacity-60 data-popup-open:shadow-none pointer-coarse:h-11",
    rail ? "w-10 justify-center" : "w-full",
  );
  const face = (
    <>
      <Initial name={active.name} active />
      {rail ? null : (
        <>
          <span className="text-foreground min-w-0 flex-1 truncate text-sm font-semibold">{active.name}</span>
          <ChevronSelectorVertical className="text-quaternary size-4 shrink-0" />
        </>
      )}
    </>
  );
  const list = (
    <Command label="Organizations">
      <div className={cn(!searchable && "sr-only")}>
        <CommandInput
          placeholder="Find an organization"
          wrapperClassName="m-1 h-9 gap-2 rounded-md border px-3"
          className="text-sm"
        />
      </div>
      <CommandList className="max-h-96 p-0">
        <CommandGroup heading={searchable || phone ? undefined : "Organizations"} className="p-0">
          {active.organizations.map((organization) => {
            const current = organization.id === active.id;
            const second = current ? role : organization.parent ? `in ${organization.parent.name}` : null;
            return (
              <CommandItem
                key={organization.id}
                value={`${organization.name} ${organization.id}`}
                keywords={organization.parent ? [organization.parent.name] : undefined}
                aria-current={current ? "true" : undefined}
                className="min-h-10"
                onSelect={() => {
                  void choose(organization.id);
                }}
              >
                <Initial name={organization.name} active={current} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{organization.name}</span>
                  {second ? (
                    <span className="text-muted-foreground truncate text-xs font-normal first-letter:uppercase">
                      {second}
                    </span>
                  ) : null}
                </span>
                {current ? <Check className="text-primary!" /> : null}
              </CommandItem>
            );
          })}
        </CommandGroup>
        {/* Stays in sight under a long list; inside it still, so the arrow keys reach it. */}
        <CommandItem
          forceMount
          className="border-border bg-raised sticky bottom-0 min-h-10 rounded-none border-t"
          value="create organization"
          onSelect={() => {
            setOpen(false);
            router.history.push("/create-organization");
          }}
        >
          <Plus />
          Create organization
        </CommandItem>
      </CommandList>
    </Command>
  );

  // A phone shows the list as a sheet from below.
  if (phone) {
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger disabled={switching} aria-label={triggerLabel} className={triggerClass}>
          {face}
        </DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Organizations</DialogTitle>
          </DialogHeader>
          <DialogBody>{list}</DialogBody>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger disabled={switching} aria-label={triggerLabel} className={triggerClass}>
        {face}
      </PopoverTrigger>
      <PopoverContent align="start" side={rail ? "right" : "bottom"} className="w-75 gap-0 p-1">
        {list}
      </PopoverContent>
    </Popover>
  );
}
