import { useQueryClient } from "@tanstack/react-query";
import { Link, useRouter } from "@tanstack/react-router";
import { LogOut01, Monitor01, Moon01, Server01, Settings01, Sun, User01 } from "@untitledui/icons";

import { Avatar, AvatarFallback, AvatarImage } from "@vidcastx/ui/components/avatar";
import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSegment,
  DropdownMenuSegments,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import type { ThemeMode } from "#app/lib/use-theme";
import { signOut } from "#app/features/auth";
import { failureToast } from "#app/lib/error-notice";
import { initialsOf } from "#app/lib/initials";
import { useIsPhone } from "#app/lib/use-media-query";
import { useTheme } from "#app/lib/use-theme";

export interface ShellUser {
  name: string;
  email: string;
  image?: string | null;
}

const THEMES = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon01 },
  { value: "auto", label: "System", icon: Monitor01 },
] as const;

function isThemeMode(value: unknown): value is ThemeMode {
  return THEMES.some((theme) => theme.value === value);
}

function UserAvatar({ user }: { user: ShellUser }) {
  return (
    <Avatar>
      {user.image ? <AvatarImage src={user.image} alt="" /> : null}
      <AvatarFallback>{initialsOf(user.name || user.email)}</AvatarFallback>
    </Avatar>
  );
}

/** The avatar at the end of the top bar: your settings, the theme and the way out. */
export function UserMenu({ user, instanceAdmin }: { user: ShellUser; instanceAdmin: boolean }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { mode, setTheme } = useTheme();

  const phone = useIsPhone();

  async function handleSignOut() {
    const result = await signOut();
    if (!result.ok) {
      failureToast("Could not sign out", result.message);
      return;
    }
    queryClient.clear();
    await router.invalidate();
    router.history.push("/sign-in");
  }

  const themeRow = (
    <div className="flex h-10 items-center justify-between gap-4 px-2 max-md:h-12">
      <span aria-hidden className="text-secondary-foreground text-sm font-medium">
        Theme
      </span>
      <DropdownMenuSegments
        aria-label="Theme"
        value={mode}
        onValueChange={(value: unknown) => {
          if (isThemeMode(value)) setTheme(value);
        }}
      >
        {THEMES.map(({ value, label, icon: Icon }) => (
          <DropdownMenuSegment key={value} value={value} aria-label={label} title={label}>
            <Icon />
          </DropdownMenuSegment>
        ))}
      </DropdownMenuSegments>
    </div>
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Your account"
        render={<Button variant="ghost" size="icon-sm" className="rounded-full" />}
      >
        <UserAvatar user={user} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="md:w-66">
        <div className="flex items-center gap-2 p-2">
          <UserAvatar user={user} />
          <span className="grid min-w-0">
            <span className="text-foreground truncate text-sm font-medium">{user.name}</span>
            <span className="text-muted-foreground truncate text-sm">{user.email}</span>
          </span>
        </div>
        <DropdownMenuSeparator />
        {/* A phone's sheet starts with the theme. */}
        {phone ? themeRow : null}
        <DropdownMenuItem render={<Link to="/settings/account" />}>
          <User01 />
          Account settings
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link to="/settings/organization" />}>
          <Settings01 />
          Organization settings
        </DropdownMenuItem>
        {instanceAdmin ? (
          <DropdownMenuItem render={<Link to="/admin" />}>
            <Server01 />
            Instance administration
          </DropdownMenuItem>
        ) : null}
        {phone ? null : themeRow}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            void handleSignOut();
          }}
        >
          <LogOut01 />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
