// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test } from "vitest";

import { ActiveOrgProvider } from "#app/features/organizations";
import { CreateActionsProvider } from "#app/features/shell/components/create-actions-provider";
import { folderQueryOptions } from "#app/lib/folder-query";
import { installFakeApi, reply } from "#app/test/fake-api";
import { TEST_ORG } from "#app/test/render";

const FOLDER = { id: "fld_press", name: "Press", parentId: null };

/** The library route with the ID it has in the app, which the provider looks for. */
async function renderInFolder() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute({
    component: () => (
      <QueryClientProvider client={queryClient}>
        <ActiveOrgProvider
          value={{
            ...TEST_ORG,
            role: "owner",
            viaParent: false,
            folderLimited: false,
            instanceAdmin: false,
            organizations: [],
          }}
        >
          <CreateActionsProvider>
            <Outlet />
          </CreateActionsProvider>
        </ActiveOrgProvider>
      </QueryClientProvider>
    ),
  });
  const authenticated = createRoute({ getParentRoute: () => root, id: "_authenticated" });
  const app = createRoute({ getParentRoute: () => authenticated, id: "_app" });
  const library = createRoute({ getParentRoute: () => app, path: "/library" });
  const router = createRouter({
    routeTree: root.addChildren([authenticated.addChildren([app.addChildren([library])])]),
    history: createMemoryHistory({ initialEntries: [`/library?folder=${FOLDER.id}`] }),
  });
  await router.load();
  render(<RouterProvider router={router} />);
  return { user: userEvent.setup(), queryClient };
}

describe("CreateActionsProvider", () => {
  test.each([
    [false, "public"],
    [true, "private"],
  ])("starts an upload the way the folder on screen does (private: %s)", async (defaultVideoPrivate, visibility) => {
    installFakeApi()
      .on("GET", "/api/v1/folders/:id", reply({ ...FOLDER, defaultVideoPrivate }))
      .on(
        "GET",
        "/api/v1/folders/browse",
        reply({ folder: FOLDER, ancestors: [FOLDER], folders: [], pinnedFolders: [], videos: [], pinnedVideos: [] }),
      );
    const { user, queryClient } = await renderInFolder();
    await waitFor(() => {
      expect(queryClient.getQueryData(folderQueryOptions(TEST_ORG.id, FOLDER.id).queryKey)).toBeDefined();
    });

    await user.keyboard("u");

    expect(await screen.findByRole("dialog", { name: "Upload a video" })).toBeVisible();
    expect(screen.getByLabelText("Visibility")).toHaveValue(visibility);
  });
});
