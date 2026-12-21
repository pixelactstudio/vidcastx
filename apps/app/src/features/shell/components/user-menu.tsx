import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { Building2, ChevronsUpDown, LogOut, Monitor, Moon, ShieldCheck, Sun, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Avatar, AvatarBadge, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@vidcastx/ui/components/sidebar";

import type { ThemeMode } from "#app/lib/use-theme";
import { signOut } from "#app/features/auth";
import { useActiveOrg } from "#app/features/organizations";
import { initialsOf } from "#app/lib/initials";
import { useTheme } from "#app/lib/use-theme";

interface UserMenuProps {
  name: string;
  email: string;
  image: string | null;
}

const THEMES: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "auto", label: "System", icon: Monitor },
];

function isThemeMode(value: string): value is ThemeMode {
  return THEMES.some((theme) => theme.value === value);
}

export function UserMenu({ name, email, image }: UserMenuProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mode, setTheme } = useTheme();
  const { instanceAdmin } = useActiveOrg();

  async function handleSignOut() {
    const result = await signOut();
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    queryClient.clear();
    await router.invalidate();
    router.history.push("/sign-in");
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" />}>
            <Avatar className="size-8">
              {image ? <AvatarImage src={image} alt="" /> : null}
              <AvatarFallback>{initialsOf(name || email)}</AvatarFallback>
              <AvatarBadge className="bg-status-ready size-2.5" />
            </Avatar>
            <span className="grid flex-1 text-left">
              <span className="text-foreground truncate text-sm font-semibold">{name}</span>
              <span className="text-muted-foreground truncate text-xs font-normal">{email}</span>
            </span>
            <ChevronsUpDown className="ml-auto size-4!" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" side="top" className="min-w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex flex-col gap-0.5">
                <span className="text-foreground truncate font-medium">{name}</span>
                <span className="truncate font-normal">{email}</span>
              </DropdownMenuLabel>
              <DropdownMenuItem render={<Link to="/settings/account" />}>
                <UserRound />
                Account settings
              </DropdownMenuItem>
              <DropdownMenuItem render={<Link to="/settings/organization" />}>
                <Building2 />
                Organization settings
              </DropdownMenuItem>
              {instanceAdmin ? (
                <DropdownMenuItem render={<Link to="/admin" />}>
                  <ShieldCheck />
                  Instance administration
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Theme</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={mode}
                onValueChange={(value: unknown) => {
                  if (typeof value === "string" && isThemeMode(value)) setTheme(value);
                }}
              >
                {THEMES.map(({ value, label, icon: Icon }) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    <Icon />
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                void handleSignOut();
              }}
            >
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
