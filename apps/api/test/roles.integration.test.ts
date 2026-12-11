import { app } from "@server/app";
import { describe, expect, it } from "vitest";

import { insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

/**
 * The role matrix of every guarded /v1 route (see the docs' Members page):
 *
 * - owners, admins and API keys may do everything except manage API keys (sessions only);
 * - a member may read, upload, and change the videos they uploaded (including their visibility);
 * - a member may not change other people's videos, trash, restore or delete for good (except their own
 *   unfinished draft), re-run AI, generate storyboards, edit captions, delete folders, or manage keys and webhooks;
 * - a viewer may list and watch (including minting a playback token) but change nothing (MKT-16);
 * - the audit log, folder access, email domains and sub-organizations are for managers only;
 * - no credentials answer 401; another organization's resources answer 404.
 */
type Caller = "owner" | "admin" | "member" | "uploader" | "viewer" | "apiKey" | "anonymous" | "otherOrg";

interface World {
  orgId: string;
  /** The member who uploaded the target video (`uploader`), and a member who did not (`member`). */
  uploaderId: string;
  headers: Record<Caller, Record<string, string>>;
}

async function createWorld(): Promise<World> {
  const owner = await createSession({ role: "owner" });
  const [admin, member, uploader, viewer, otherOrg] = await Promise.all([
    createSession({ role: "admin", orgId: owner.orgId }),
    createSession({ role: "member", orgId: owner.orgId }),
    createSession({ role: "member", orgId: owner.orgId }),
    createSession({ role: "viewer", orgId: owner.orgId }),
    createSession({ role: "owner" }),
  ]);
  const { data } = await api.v1["api-keys"].post({ name: "Roles" }, { headers: owner.headers });
  return {
    orgId: owner.orgId,
    uploaderId: uploader.userId,
    headers: {
      owner: owner.headers,
      admin: admin.headers,
      member: member.headers,
      uploader: uploader.headers,
      viewer: viewer.headers,
      apiKey: { authorization: `Bearer ${data?.secret ?? ""}` },
      anonymous: {},
      otherOrg: otherOrg.headers,
    },
  };
}

interface RouteCase {
  name: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  /** Creates the target (a fresh one per caller) and returns the path and body to send. */
  prepare: (world: World) => Promise<{ path: string; body?: unknown }>;
  /** Callers allowed through the guard; the rest of the org's callers get 403. */
  allowed: readonly Caller[];
  /** Whether `otherOrg` addresses a resource of another org (404) rather than its own collection. */
  scoped: boolean;
}

const MANAGERS = ["owner", "admin", "apiKey"] as const;
const EVERYONE = [...MANAGERS, "member", "uploader", "viewer"] as const;

const ownVideo = async (world: World, overrides: Parameters<typeof insertVideo>[1] = {}) =>
  insertVideo(world.orgId, { uploaderId: world.uploaderId, status: "ready", ...overrides });

const ROUTES: RouteCase[] = [
  {
    name: "list videos",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/videos" }),
    allowed: EVERYONE,
    scoped: false,
  },
  {
    name: "mint a playback token",
    method: "POST",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}/playback-token`, body: {} }),
    allowed: EVERYONE,
    scoped: true,
  },
  {
    name: "create a video",
    method: "POST",
    prepare: () => Promise.resolve({ path: "/api/v1/videos", body: { filename: "new.mp4" } }),
    allowed: [...MANAGERS, "member", "uploader"],
    scoped: false,
  },
  {
    name: "create a folder",
    method: "POST",
    prepare: () => Promise.resolve({ path: "/api/v1/folders", body: { name: "New" } }),
    allowed: [...MANAGERS, "member", "uploader"],
    scoped: false,
  },
  {
    name: "list audit events",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/audit-events" }),
    allowed: MANAGERS,
    scoped: false,
  },
  {
    name: "list folder access",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/folder-access" }),
    allowed: MANAGERS,
    scoped: false,
  },
  {
    name: "list email domains",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/organization/domains" }),
    allowed: MANAGERS,
    scoped: false,
  },
  {
    name: "list sub-organizations",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/organization/children" }),
    allowed: MANAGERS,
    scoped: false,
  },
  {
    name: "edit a video's title",
    method: "PATCH",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}`, body: { title: "Renamed" } }),
    allowed: [...MANAGERS, "uploader"],
    scoped: true,
  },
  {
    name: "make a video public",
    method: "PATCH",
    prepare: async (world) => ({
      path: `/api/v1/videos/${(await ownVideo(world)).id}`,
      body: { visibility: "public" },
    }),
    allowed: [...MANAGERS, "uploader"],
    scoped: true,
  },
  {
    name: "move a video to the trash",
    method: "DELETE",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}` }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "restore a video from the trash",
    method: "POST",
    prepare: async (world) => ({
      path: `/api/v1/videos/${(await ownVideo(world, { deletedAt: new Date() })).id}/restore`,
    }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "delete a ready video for good",
    method: "DELETE",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}/permanent` }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "discard an unfinished draft",
    method: "DELETE",
    prepare: async (world) => ({
      path: `/api/v1/videos/${(await ownVideo(world, { status: "draft" })).id}/permanent`,
    }),
    allowed: [...MANAGERS, "uploader"],
    scoped: true,
  },
  {
    name: "re-run AI",
    method: "POST",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}/ai/rerun` }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "generate a storyboard",
    method: "POST",
    prepare: async (world) => ({ path: `/api/v1/videos/${(await ownVideo(world)).id}/storyboard` }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "upload captions",
    method: "POST",
    prepare: async (world) => ({
      path: `/api/v1/videos/${(await ownVideo(world)).id}/captions`,
      body: { language: "en", vtt: "WEBVTT\n\n00:00.000 --> 00:01.000\nHello\n" },
    }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "translate captions",
    method: "POST",
    prepare: async (world) => ({
      path: `/api/v1/videos/${(await ownVideo(world)).id}/captions/translate`,
      body: { languages: ["fr"] },
    }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "delete a folder",
    method: "DELETE",
    prepare: async (world) => ({ path: `/api/v1/folders/${(await insertFolder(world.orgId)).id}` }),
    allowed: MANAGERS,
    scoped: true,
  },
  {
    name: "create an API key",
    method: "POST",
    prepare: () => Promise.resolve({ path: "/api/v1/api-keys", body: { name: "Another" } }),
    allowed: ["owner", "admin"],
    scoped: false,
  },
  {
    name: "list API keys",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/api-keys" }),
    allowed: ["owner", "admin"],
    scoped: false,
  },
  {
    name: "create a webhook",
    method: "POST",
    prepare: () => Promise.resolve({ path: "/api/v1/webhooks", body: { url: "https://hooks.example.com/vidcastx" } }),
    allowed: MANAGERS,
    scoped: false,
  },
  {
    name: "list webhooks",
    method: "GET",
    prepare: () => Promise.resolve({ path: "/api/v1/webhooks" }),
    allowed: MANAGERS,
    scoped: false,
  },
];

const CALLERS: readonly Caller[] = [
  "owner",
  "admin",
  "member",
  "uploader",
  "viewer",
  "apiKey",
  "anonymous",
  "otherOrg",
];

function expected(route: RouteCase, caller: Caller): "allowed" | 401 | 403 | 404 {
  if (caller === "anonymous") return 401;
  if (caller === "otherOrg") return route.scoped ? 404 : "allowed";
  return route.allowed.includes(caller) ? "allowed" : 403;
}

async function send(route: RouteCase, world: World, caller: Caller): Promise<number> {
  const { path, body } = await route.prepare(world);
  const headers: Record<string, string> = { ...world.headers[caller] };
  if (body !== undefined) headers["content-type"] = "application/json";
  const response = await app.handle(
    new Request(`http://localhost${path}`, {
      method: route.method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
  return response.status;
}

describe("the role matrix", () => {
  it.each(ROUTES.map((route) => [route.name, route] as const))("%s", async (_name, route) => {
    const world = await createWorld();
    for (const caller of CALLERS) {
      const status = await send(route, world, caller);
      const want = expected(route, caller);
      if (want === "allowed") {
        // Past the guard: the route may still refuse for its own reasons (409 not ready, 503 AI off).
        expect([401, 403, 404], `${route.name} as ${caller}`).not.toContain(status);
      } else {
        expect(status, `${route.name} as ${caller}`).toBe(want);
      }
    }
  });
});
