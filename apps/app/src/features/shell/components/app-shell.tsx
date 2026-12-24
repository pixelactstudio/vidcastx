import type { ReactNode } from "react";

import type { InstanceSection } from "#app/features/shell/components/app-sidebar";
import type { ShellUser } from "#app/features/shell/components/user-menu";
import { useActiveOrg, useCanEdit } from "#app/features/organizations";
import { AppSidebar, InstanceSidebar } from "#app/features/shell/components/app-sidebar";
import { AppTopbar } from "#app/features/shell/components/app-topbar";
import { CreateActionsProvider } from "#app/features/shell/components/create-actions-provider";
import { ShellFrame } from "#app/features/shell/components/shell-frame";
import { UserMenu } from "#app/features/shell/components/user-menu";
import { useCreateActions } from "#app/features/shell/hooks/use-create-actions";
import { UploadsTray } from "#app/features/uploads";

function AppBar({ user, onOpenNav }: { user: ShellUser; onOpenNav: () => void }) {
  const actions = useCreateActions();
  // Viewers only watch (MKT-16): no uploads, folders or streams to create.
  const canEdit = useCanEdit();
  const { instanceAdmin } = useActiveOrg();
  return (
    <AppTopbar actions={actions} canEdit={canEdit} onOpenNav={onOpenNav}>
      <UserMenu user={user} instanceAdmin={instanceAdmin} />
    </AppTopbar>
  );
}

/** The shell around every signed-in screen. Also hosts the app-wide create dialogs and the upload tray. */
export function AppShell({ user, children }: { user: ShellUser; children: ReactNode }) {
  return (
    <CreateActionsProvider>
      <ShellFrame
        sidebar={(props) => <AppSidebar {...props} />}
        topbar={(openNav) => <AppBar user={user} onOpenNav={openNav} />}
      >
        {children}
      </ShellFrame>
      <UploadsTray />
    </CreateActionsProvider>
  );
}

/** The shell of the instance administrator's page, which works without an organization. */
export function InstanceShell({
  user,
  section,
  children,
}: {
  user: ShellUser;
  section: InstanceSection;
  children: ReactNode;
}) {
  return (
    <ShellFrame
      sidebar={(props) => <InstanceSidebar {...props} current={section} />}
      topbar={(openNav) => (
        <AppTopbar actions={null} canEdit={false} onOpenNav={openNav}>
          <UserMenu user={user} instanceAdmin />
        </AppTopbar>
      )}
    >
      {children}
    </ShellFrame>
  );
}
