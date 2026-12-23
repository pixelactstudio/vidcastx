import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import type { OrgRole } from "#app/lib/permissions";
import { ActiveOrgProvider } from "#app/features/organizations";

interface RenderOptions {
  /** The signed-in user's role in the active organization. */
  role?: OrgRole;
  /** The URL the app starts at. */
  url?: string;
  /** Route patterns the app may navigate to; the component under test stays on screen. */
  paths?: string[];
  /** Limited to some folders of the library (MKT-16). */
  folderLimited?: boolean;
  /** The organization is a child of this one, and opened through the role there. */
  parent?: { id: string; name: string };
  /** The other organizations the user can open. */
  others?: OrganizationSummary[];
  /** Named by the server's INSTANCE_ADMIN_EMAILS (DATA-20). */
  instanceAdmin?: boolean;
}

export const TEST_ORG = { id: "org_test", name: "Acme" } as const;

/**
 * Renders a component the way the app shell does: inside the router (so links
 * and navigation work), a fresh query cache and the active organization.
 * Returns a `user-event` session and the router, whose location shows where
 * the component navigated to.
 */
export async function renderInApp(
  ui: ReactElement,
  {
    role = "owner",
    url = "/",
    paths = [],
    folderLimited = false,
    parent,
    others = [],
    instanceAdmin = false,
  }: RenderOptions = {},
) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <ActiveOrgProvider
          value={{
            ...TEST_ORG,
            role,
            viaParent: parent !== undefined,
            folderLimited,
            instanceAdmin,
            organizations: [
              {
                ...TEST_ORG,
                slug: "acme",
                role,
                viaParent: parent !== undefined,
                parent: parent ?? null,
                suspended: false,
              },
              ...others,
            ],
          }}
        >
          {ui}
        </ActiveOrgProvider>
      </QueryClientProvider>
    ),
  });
  const children = paths.map((path) => createRoute({ getParentRoute: () => root, path }));
  const router = createRouter({
    routeTree: root.addChildren(children),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup({ applyAccept: false }), router, queryClient };
}
