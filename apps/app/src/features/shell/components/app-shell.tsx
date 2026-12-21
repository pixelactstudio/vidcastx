import type { ReactNode } from "react";

import { SidebarInset, SidebarProvider } from "@vidcastx/ui/components/sidebar";

import { AppSidebar } from "#app/features/shell/components/app-sidebar";
import { AppTopbar } from "#app/features/shell/components/app-topbar";
import { CreateActionsProvider } from "#app/features/shell/components/create-actions-provider";
import { UploadsTray } from "#app/features/uploads";

interface AppShellProps {
  user: { name: string; email: string; image?: string | null };
  children: ReactNode;
}

/**
 * The inset-sheet shell around every signed-in screen: the sidebar sits on the canvas, the page lives on a
 * white sheet with a 12px radius, under the top bar. Also hosts the app-wide create dialogs.
 */
export function AppShell({ user, children }: AppShellProps) {
  return (
    <SidebarProvider className="bg-canvas">
      <CreateActionsProvider>
        <AppSidebar user={user} />
        <SidebarInset className="md:h-[calc(100svh-1rem)] md:overflow-y-auto">
          <AppTopbar />
          <div className="mx-auto flex w-full max-w-[90rem] flex-1 flex-col gap-6 px-4 pt-6 pb-12 md:px-8 md:pt-8">
            {children}
          </div>
        </SidebarInset>
        <UploadsTray />
      </CreateActionsProvider>
    </SidebarProvider>
  );
}
