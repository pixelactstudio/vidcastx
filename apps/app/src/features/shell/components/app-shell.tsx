import type { ReactNode } from "react";

import { SidebarInset, SidebarProvider } from "@vidcastx/ui/components/sidebar";

import { AppSidebar } from "#app/features/shell/components/app-sidebar";
import { AppTopbar } from "#app/features/shell/components/app-topbar";
import { CreateActionsProvider } from "#app/features/shell/components/create-actions-provider";
import { UploadsTray } from "#app/features/uploads";

interface AppShellProps {
  user: { name: string; email: string };
  children: ReactNode;
}

/** Sidebar layout around every signed-in screen, with the top bar and the app-wide create dialogs. */
export function AppShell({ user, children }: AppShellProps) {
  return (
    <SidebarProvider>
      <CreateActionsProvider>
        <AppSidebar user={user} />
        <SidebarInset>
          <AppTopbar />
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:px-8">{children}</div>
        </SidebarInset>
        <UploadsTray />
      </CreateActionsProvider>
    </SidebarProvider>
  );
}
