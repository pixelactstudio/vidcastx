// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { createMemoryHistory, createRouter } from "@tanstack/react-router";
import { beforeEach, describe, expect, test, vi } from "vitest";

import type { OrganizationContext, OrganizationSummary } from "#app/features/organizations/api/organization.functions";
import type { PlaybackPageSettings, ViewerPage } from "#app/features/watch/api/playback.functions";
import type { AppSession } from "#app/lib/auth.functions";
import { DEFAULT_AUTH_CONFIG } from "#app/features/auth/utils/auth-config";
import { getOrganizationContext } from "#app/features/organizations/api/organization.functions";
import { loadViewerPage } from "#app/features/watch/api/playback.functions";
import { getAuthConfig, getSession } from "#app/lib/auth.functions";
import { routeTree } from "#app/routeTree.gen";

// Server functions are the app's RPC boundary: they run on the server, with the request's cookie.
// The routes are real; these are the only seams faked.
vi.mock("#app/lib/auth.functions", () => ({ getSession: vi.fn(), getAuthConfig: vi.fn() }));
vi.mock("#app/features/organizations/api/organization.functions", () => ({
  getOrganizationContext: vi.fn(),
  listOrganizations: vi.fn(),
}));
vi.mock("#app/features/watch/api/playback.functions", () => ({ loadViewerPage: vi.fn() }));
vi.mock("#app/features/playlists/api/public-playlist.functions", () => ({ loadPublicPlaylist: vi.fn() }));

const PAGE_SETTINGS: PlaybackPageSettings = {
  access: "token",
  watchPage: true,
  embed: true,
  embedDomains: [],
  branding: { name: null, logoUrl: null, accentColor: null, playerColor: null },
};

function viewerPage(load: ViewerPage["load"], settings: PlaybackPageSettings | null = PAGE_SETTINGS): ViewerPage {
  return { playbackId: "pb_abc123", load, settings, token: undefined };
}

const ORGANIZATIONS: OrganizationSummary[] = [
  { id: "org_acme", name: "Acme", slug: "acme", role: "admin", viaParent: false, parentName: null, suspended: false },
  {
    id: "org_side",
    name: "Side project",
    slug: "side-project",
    role: "owner",
    viaParent: false,
    parentName: null,
    suspended: false,
  },
];

/** What `GET /v1/me` tells the app about the user's organizations. */
function organizationContext(overrides: Partial<OrganizationContext> = {}): OrganizationContext {
  return {
    organizations: ORGANIZATIONS,
    role: "admin",
    blocked: null,
    folderLimited: false,
    instanceAdmin: false,
    twoFactorEnabled: false,
    ...overrides,
  };
}

function session(overrides: { hasOrganization?: boolean; activeOrganizationId?: string | null } = {}): AppSession {
  return {
    user: {
      id: "usr_1",
      name: "Ada",
      email: "ada@example.test",
      image: null,
      emailVerified: true,
      hasOrganization: overrides.hasOrganization ?? true,
    },
    session: { id: "ses_1", activeOrganizationId: overrides.activeOrganizationId ?? "org_acme" },
  };
}

/** The search parameters the destination route settled on after validating the URL's. */
function searchOf(router: Awaited<ReturnType<typeof visit>>) {
  return router.state.matches.at(-1)?.search;
}

/** Opens a URL in the real app router and waits until its guards and loaders are done. */
async function visit(url: string) {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient: new QueryClient() },
  });
  await router.load();
  return router;
}

beforeEach(() => {
  vi.mocked(getSession).mockResolvedValue(null);
  vi.mocked(getAuthConfig).mockResolvedValue(DEFAULT_AUTH_CONFIG);
  vi.mocked(getOrganizationContext).mockResolvedValue(organizationContext());
});

describe("signed-in screens", () => {
  test("send a signed-out visitor to sign in and remember where they were going", async () => {
    const router = await visit("/library?folder=fld_marketing");

    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.location.search).toEqual({ redirect: "/library?folder=fld_marketing" });
  });

  test("open for a signed-in member of the active organization, with their role", async () => {
    vi.mocked(getSession).mockResolvedValue(session());
    vi.mocked(getOrganizationContext).mockResolvedValue(organizationContext({ role: "member", folderLimited: true }));

    const router = await visit("/library");

    expect(router.state.location.pathname).toBe("/library");
    const app = router.state.matches.find((match) => match.routeId === "/_authenticated/_app");
    expect(app?.context.activeOrg).toEqual({
      id: "org_acme",
      name: "Acme",
      role: "member",
      organizations: ORGANIZATIONS,
      viaParent: false,
      folderLimited: true,
      instanceAdmin: false,
    });
    expect(app?.context.blocked).toBeNull();
  });

  test("keep a user whose organization requires two-factor in the app, to show them why", async () => {
    vi.mocked(getSession).mockResolvedValue(session());
    vi.mocked(getOrganizationContext).mockResolvedValue(
      organizationContext({ role: null, blocked: "two_factor_required" }),
    );

    const router = await visit("/library");

    expect(router.state.location.pathname).toBe("/library");
    const app = router.state.matches.find((match) => match.routeId === "/_authenticated/_app");
    expect(app?.context.blocked).toBe("two_factor_required");
  });

  test("ask for another organization when the active one was deleted", async () => {
    vi.mocked(getSession).mockResolvedValue(session());
    vi.mocked(getOrganizationContext).mockResolvedValue(organizationContext({ role: null, blocked: "org_deleted" }));

    expect((await visit("/library")).state.location.pathname).toBe("/create-organization");
  });

  test("open the administration area to instance administrators only", async () => {
    vi.mocked(getSession).mockResolvedValue(session());
    vi.mocked(getOrganizationContext).mockResolvedValue(organizationContext({ instanceAdmin: true }));
    const admin = await visit("/admin");
    expect(admin.state.matches.some((match) => match.routeId === "/_authenticated/admin")).toBe(true);
    expect(admin.state.matches.some((match) => match.status === "notFound")).toBe(false);

    vi.mocked(getOrganizationContext).mockResolvedValue(organizationContext());
    const member = await visit("/admin");
    expect(member.state.matches.some((match) => match.status === "notFound")).toBe(true);
  });

  test("ask a user with no organization to create one", async () => {
    vi.mocked(getSession).mockResolvedValue(session({ hasOrganization: false, activeOrganizationId: null }));

    const router = await visit("/members");

    expect(router.state.location.pathname).toBe("/create-organization");
  });

  test("ask for an organization when the session's active one is not among the user's", async () => {
    vi.mocked(getSession).mockResolvedValue(session({ activeOrganizationId: "org_removed" }));

    const router = await visit("/developers/api-keys");

    expect(router.state.location.pathname).toBe("/create-organization");
  });
});

function unknown(router: Awaited<ReturnType<typeof visit>>) {
  return router.state.matches.find((match) => match.routeId === "/$");
}

describe("an address no screen answers", () => {
  test("is not found on its own for a visitor", async () => {
    const page = unknown(await visit("/nowhere/at/all"));

    expect(page?.status).toBe("notFound");
    expect(page?.context.shell).toBeNull();
  });

  test("is not found inside the app for someone working in an organization", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    for (const path of ["/nowhere", "/library/nonsense"]) {
      const page = unknown(await visit(path));
      expect(page?.status).toBe("notFound");
      expect(page?.context.shell?.activeOrg.name).toBe("Acme");
    }
  });
});

describe("signed-out screens", () => {
  test("show the sign-in page to a visitor, with the social providers the API offers", async () => {
    vi.mocked(getAuthConfig).mockResolvedValue({ ...DEFAULT_AUTH_CONFIG, providers: ["github"] });

    const router = await visit("/sign-in");

    expect(router.state.location.pathname).toBe("/sign-in");
    expect(router.state.matches.find((match) => match.routeId === "/_guest/sign-in")?.loaderData).toMatchObject({
      providers: ["github"],
    });
  });

  test("send someone who is already signed in home", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    expect((await visit("/sign-in")).state.location.pathname).toBe("/home");
    expect((await visit("/sign-up")).state.location.pathname).toBe("/home");
  });

  test("lead the front door home or to sign in", async () => {
    expect((await visit("/")).state.location.pathname).toBe("/sign-in");

    vi.mocked(getSession).mockResolvedValue(session());
    expect((await visit("/")).state.location.pathname).toBe("/home");
  });

  test("keep invitation links open to visitors without a session", async () => {
    const router = await visit("/accept-invitation/inv_123");

    expect(router.state.location.pathname).toBe("/accept-invitation/inv_123");
    expect(
      router.state.matches.find((match) => match.routeId === "/accept-invitation/$invitationId")?.context.session,
    ).toBeNull();
  });
});

describe("links with search parameters", () => {
  test("start a video at the second named by ?t=, in any of the accepted spellings", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    expect(searchOf(await visit("/videos/vid_1?t=90"))).toEqual({ t: 90 });
    expect(searchOf(await visit("/videos/vid_1?t=1:30"))).toEqual({ t: 90 });
    expect(searchOf(await visit("/videos/vid_1?t=1m30s"))).toEqual({ t: 90 });
  });

  test("open a video from the top when ?t= is mangled", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    const router = await visit("/videos/vid_1?t=soon");

    expect(router.state.location.pathname).toBe("/videos/vid_1");
    expect(searchOf(router)).toEqual({});
  });

  test("show the library root when the folder parameter is not a folder id", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    expect(searchOf(await visit("/library?folder=fld_marketing"))).toEqual({ folder: "fld_marketing" });
    expect(searchOf(await visit("/library?folder=../etc"))).toEqual({});
  });

  test("show the search page without a query when q is blank", async () => {
    vi.mocked(getSession).mockResolvedValue(session());

    expect(searchOf(await visit("/search?q=launch%20plan"))).toEqual({ q: "launch plan" });
    expect(searchOf(await visit("/search?q=%20%20"))).toEqual({});
  });
});

describe("public watch page", () => {
  test("loads the playback for the link's id and token, with no sign-in", async () => {
    const found = viewerPage({ ok: false, failure: "needs-token" });
    vi.mocked(loadViewerPage).mockResolvedValue(found);

    const router = await visit("/v/pb_abc123?token=eyJ.signed.jwt&t=45");

    expect(loadViewerPage).toHaveBeenCalledWith({ data: { playbackId: "pb_abc123", token: "eyJ.signed.jwt" } });
    expect(router.state.matches.find((match) => match.routeId === "/v/$playbackId")?.loaderData).toEqual(found);
    expect(searchOf(router)).toEqual({ token: "eyJ.signed.jwt", t: 45 });
  });

  test("loads it again when the token changes, and ignores an unusable token", async () => {
    vi.mocked(loadViewerPage).mockResolvedValue(viewerPage({ ok: false, failure: "bad-token" }));

    await visit("/v/pb_abc123?token=");

    expect(loadViewerPage).toHaveBeenCalledWith({ data: { playbackId: "pb_abc123", token: undefined } });
  });

  test("shows not found for a mangled playback id without asking the API (WEB-35)", async () => {
    vi.mocked(loadViewerPage).mockClear();
    for (const path of ["/v/abc", "/v/pb_abc-", "/embed/pb_"]) {
      const router = await visit(path);
      const page = router.state.matches.find(
        (match) => match.routeId === "/v/$playbackId" || match.routeId === "/embed/$playbackId",
      );
      expect(page?.loaderData).toMatchObject({ load: { ok: false, failure: "not-found" }, settings: null });
    }
    expect(loadViewerPage).not.toHaveBeenCalled();
  });

  test("keeps an embed out of search results", async () => {
    vi.mocked(loadViewerPage).mockResolvedValue(viewerPage({ ok: false, failure: "not-found" }, null));

    const router = await visit("/embed/pb_abc123");

    const embed = router.state.matches.find((match) => match.routeId === "/embed/$playbackId");
    expect(embed?.meta).toContainEqual({ name: "robots", content: "noindex" });
  });

  test("titles the page with the organization's brand name", async () => {
    const branding = { ...PAGE_SETTINGS.branding, name: "Acme" };
    vi.mocked(loadViewerPage).mockResolvedValue(
      viewerPage({ ok: false, failure: "password" }, { ...PAGE_SETTINGS, access: "password", branding }),
    );

    const router = await visit("/v/pb_abc123");

    const watch = router.state.matches.find((match) => match.routeId === "/v/$playbackId");
    expect(watch?.meta).toContainEqual({ title: "This video is password protected · Acme" });
  });

  test("answers not found when the organization turned the watch page off (CFGO-12)", async () => {
    vi.mocked(loadViewerPage).mockResolvedValue(
      viewerPage({ ok: false, failure: "needs-token" }, { ...PAGE_SETTINGS, watchPage: false }),
    );

    const router = await visit("/v/pb_abc123");

    const watch = router.state.matches.find((match) => match.routeId === "/v/$playbackId");
    expect(watch?.status).toBe("notFound");
  });

  test("answers not found when the embed is turned off, and keeps the watch page", async () => {
    vi.mocked(loadViewerPage).mockResolvedValue(
      viewerPage({ ok: false, failure: "needs-token" }, { ...PAGE_SETTINGS, embed: false }),
    );

    const embed = (await visit("/embed/pb_abc123")).state.matches.find(
      (match) => match.routeId === "/embed/$playbackId",
    );
    const watch = (await visit("/v/pb_abc123")).state.matches.find((match) => match.routeId === "/v/$playbackId");

    expect(embed?.status).toBe("notFound");
    expect(watch?.status).toBe("success");
  });
});
