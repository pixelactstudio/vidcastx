import type { ReactNode } from "react";

import { Separator } from "@vidcastx/ui/components/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@vidcastx/ui/components/sidebar";

import { AppSidebar } from "#app/features/shell/components/app-sidebar";
import { UploadsTray } from "#app/features/uploads";

interface AppShellProps {
  user: { name: string; email: string };
  children: ReactNode;
}

/** Sidebar layout around every signed-in screen. */
export function AppShell({ user, children }: AppShellProps) {
  return (
    <SidebarProvider>
      <AppSidebar user={user} />
      <SidebarInset>
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4 md:hidden">
          <SidebarTrigger />
          <Separator orientation="vertical" className="h-4" />
          <span className="text-sm font-medium">VidcastX</span>
        </header>
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">{children}</div>
      </SidebarInset>
      <UploadsTray />
    </SidebarProvider>
  );
}
