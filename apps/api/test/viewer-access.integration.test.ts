import { app } from "@server/app";
import { NETWORK_REFUSED, SITE_REFUSED } from "@server/modules/v1/viewer-access/rules";
import { ownHosts, resolveViewerSettings } from "@server/modules/v1/viewer-access/settings";
import { describe, expect, it } from "vitest";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { videoViewerSettings } from "@vidcastx/database/schema/viewer-settings-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";

useTestApp();

const PLAYBACK = "http://localhost:4001/api/v1/playback";

/** A ready video with a poster, in the session's organization. */
async function seedVideo(orgId: string, options: { visibility?: "public" | "private"; uploaderId?: string } = {}) {
  const video = await insertVideo(orgId, {
    title: "Course intro",
    status: "ready",
    visibility: options.visibility ?? "private",
    uploaderId: options.uploaderId ?? null,
  });
  await insertAsset(video.id, "hls_playlist", `processed/${orgId}/${video.id}/master.m3u8`);
  await insertAsset(video.id, "thumbnail", `thumbnails/${orgId}/${video.id}.jpg`);
  return video;
}

function viewerSettingsApi(videoId: string) {
  return api.v1.videos({ id: videoId })["viewer-settings"];
}

/** The poster, which answers without reading storage: a 302 when the viewer may play. */
function thumbnail(playbackId: string, headers: Record<string, string> = {}, token?: string): Promise<Response> {
  const query = token ? `?token=${token}` : "";
  return app.handle(new Request(`${PLAYBACK}/${playbackId}/thumbnail.jpg${query}`, { headers }));
}

async function errorOf(response: Response): Promise<unknown> {
  return response.json();
}

describe("GET and PATCH /api/v1/videos/:id/viewer-settings", () => {
  it("starts with token access and the organization's settings", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);

    const { data, status } = await viewerSettingsApi(video.id).get({ headers: owner.headers });

    expect(status).toBe(200);
    expect(data).toEqual({
      access: "token",
      hasPassword: false,
      watchPageEnabled: null,
      embedEnabled: null,
      embedDomains: null,
      ipAllowList: null,
      ipDenyList: null,
      callsToAction: [],
      effective: { watchPage: true, embed: true, embedDomains: [], ipAllowList: [], ipDenyList: [] },
    });
  });

  it("protects a video with a password it stores hashed and never returns (MKT-17)", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);

    const { data, status } = await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );

    expect(status).toBe(200);
    expect(data).toMatchObject({ access: "password", hasPassword: true });
    expect(JSON.stringify(data)).not.toContain("scrypt");
    expect(JSON.stringify(data)).not.toContain("open sesame");
    const [row] = await db.select().from(videoViewerSettings).where(eq(videoViewerSettings.videoId, video.id));
    expect(row?.passwordHash).toMatch(/^scrypt\$/);
  });

  it("refuses password access without a password, and bad domains, addresses and calls to action", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    const end = { placement: "end" as const, text: "", buttonLabel: "Go", url: "https://example.com" };

    const refusals = [
      { access: "password" as const },
      { embedDomains: ["https://example.com/page"] },
      { ipAllowList: ["office wifi"] },
      {
        callsToAction: [
          { ...end, startSeconds: null, endSeconds: null },
          { ...end, startSeconds: null, endSeconds: null },
        ],
      },
      { callsToAction: [{ ...end, placement: "overlay" as const, startSeconds: null, endSeconds: null }] },
      { callsToAction: [{ ...end, placement: "overlay" as const, startSeconds: 10, endSeconds: 5 }] },
      { callsToAction: [{ ...end, url: "javascript:alert(1)", startSeconds: null, endSeconds: null }] },
    ];
    for (const patch of refusals) {
      const { status } = await viewerSettingsApi(video.id).patch(patch, { headers: owner.headers });
      expect(status, JSON.stringify(patch)).toBe(400);
    }
  });

  it("lets a member change only the videos they uploaded", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const theirs = await seedVideo(owner.orgId, { uploaderId: member.userId });
    const others = await seedVideo(owner.orgId);

    const refused = await viewerSettingsApi(others.id).patch({ embedEnabled: false }, { headers: member.headers });
    const allowed = await viewerSettingsApi(theirs.id).patch({ embedEnabled: false }, { headers: member.headers });
    const read = await viewerSettingsApi(others.id).get({ headers: member.headers });

    expect(refused.status).toBe(403);
    expect(allowed.status).toBe(200);
    expect(read.status).toBe(200);
  });

  it("answers 404 for another organization's video", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const video = await seedVideo(owner.orgId);

    expect((await viewerSettingsApi(video.id).get({ headers: stranger.headers })).status).toBe(404);
  });

  it("gives new calls to action an ID, keeps sent ones and serves them with the metadata (MKT-24)", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });

    const first = await viewerSettingsApi(video.id).patch(
      {
        callsToAction: [
          {
            placement: "overlay",
            text: "Try it",
            buttonLabel: "Start",
            url: "https://example.com",
            startSeconds: 5,
            endSeconds: null,
          },
          {
            placement: "end",
            text: "More",
            buttonLabel: "Enroll",
            url: "https://example.com/course",
            startSeconds: 9,
            endSeconds: 20,
          },
        ],
      },
      { headers: owner.headers },
    );
    const saved = first.data?.callsToAction ?? [];
    expect(saved.map((cta) => cta.id)).toEqual([expect.stringMatching(/^cta_/), expect.stringMatching(/^cta_/)]);
    // An end-screen call to action has no times.
    expect(saved[1]).toMatchObject({ placement: "end", startSeconds: null, endSeconds: null });

    const second = await viewerSettingsApi(video.id).patch(
      { callsToAction: saved.slice(0, 1) },
      { headers: owner.headers },
    );
    expect(second.data?.callsToAction.map((cta) => cta.id)).toEqual([saved[0]?.id]);

    const metadata = await app.handle(new Request(`${PLAYBACK}/${video.playbackId}`));
    expect(await metadata.json()).toMatchObject({ callsToAction: second.data?.callsToAction });
  });
});

describe("GET /api/v1/playback/:playbackId/page", () => {
  it("says who may watch, which pages exist and the organization's branding (CFGO-12, WEB-27)", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    await api.v1.organization.settings.patch(
      { brandName: "Acme Academy", brandAccentColor: "#112233", embedDomains: ["acme.example"] },
      { headers: owner.headers },
    );
    await viewerSettingsApi(video.id).patch({ access: "members", watchPageEnabled: false }, { headers: owner.headers });

    const { data, status } = await api.v1.playback({ playbackId: video.playbackId }).page.get();

    expect(status).toBe(200);
    expect(data).toEqual({
      access: "members",
      watchPage: false,
      embed: true,
      embedDomains: ["acme.example"],
      branding: { name: "Acme Academy", logoUrl: null, accentColor: "#112233", playerColor: "#112233" },
    });
  });

  it("calls a public video public, whatever its access setting", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });
    await viewerSettingsApi(video.id).patch({ access: "members" }, { headers: owner.headers });

    const { data } = await api.v1.playback({ playbackId: video.playbackId }).page.get();
    expect(data?.access).toBe("public");
  });

  it("gives a public video's branding before it is ready, and says nothing of any other", async () => {
    const owner = await createSession();
    await api.v1.organization.settings.patch({ brandName: "Acme Academy" }, { headers: owner.headers });
    const page = async (overrides: Parameters<typeof insertVideo>[1]) => {
      const video = await insertVideo(owner.orgId, { visibility: "public", ...overrides });
      return api.v1.playback({ playbackId: video.playbackId }).page.get();
    };

    for (const status of ["queued", "processing", "failed"] as const) {
      expect((await page({ status })).data).toMatchObject({ access: "public", branding: { name: "Acme Academy" } });
    }
    expect((await page({ status: "processing", visibility: "private" })).status).toBe(404);
    expect((await page({ status: "draft" })).status).toBe(404);
    expect((await page({ status: "failed", deletedAt: new Date() })).status).toBe(404);
    expect((await page({ status: "ready", takenDownAt: new Date() })).status).toBe(404);
  });

  it("answers 404 for an unknown playback ID", async () => {
    expect((await api.v1.playback({ playbackId: "pb_doesnotexist" }).page.get()).status).toBe(404);
  });

  it("gives an extra playback ID its video's settings, under its own policy (MKT-30)", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );
    const ids = api.v1.videos({ id: video.id })["playback-ids"];
    const signed = await ids.post({ policy: "signed" }, { headers: owner.headers });
    const open = await ids.post({ policy: "public" }, { headers: owner.headers });
    if (!signed.data || !open.data) throw new Error("no playback ID");

    const signedPage = await api.v1.playback({ playbackId: signed.data.id }).page.get();
    const openPage = await api.v1.playback({ playbackId: open.data.id }).page.get();

    expect(signedPage.data?.access).toBe("password");
    expect(openPage.data?.access).toBe("public");
  });
});

/** Asks for a member token for a playback ID, signed in with `headers` or signed out. */
function memberToken(playbackId: string, headers?: { cookie: string }) {
  return api.v1.playback({ playbackId })["member-token"].post(undefined, headers ? { headers } : {});
}

describe("POST /api/v1/playback/:playbackId/member-token", () => {
  it("mints a token for a signed-in member of a members-only video's organization (MKT-17)", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await seedVideo(owner.orgId);
    await viewerSettingsApi(video.id).patch({ access: "members" }, { headers: owner.headers });

    const { data, status } = await api.v1
      .playback({ playbackId: video.playbackId })
      ["member-token"].post(undefined, { headers: member.headers });

    expect(status).toBe(200);
    expect((await thumbnail(video.playbackId, {}, data?.token)).status).toBe(302);
    expect((await thumbnail(video.playbackId)).status).toBe(401);
  });

  it("refuses a stranger, a signed-out caller and a video that is not members-only", async () => {
    const owner = await createSession();
    const stranger = await createSession();
    const members = await seedVideo(owner.orgId);
    const tokenOnly = await seedVideo(owner.orgId);
    await viewerSettingsApi(members.id).patch({ access: "members" }, { headers: owner.headers });

    expect((await memberToken(members.playbackId, stranger.headers)).status).toBe(403);
    expect((await memberToken(members.playbackId)).status).toBe(401);
    expect((await memberToken(tokenOnly.playbackId, owner.headers)).status).toBe(404);
  });
});

describe("viewer restrictions on playback (MKT-03, MKT-06)", () => {
  it("plays only on the video's embed domains, and always from requests that name no site", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });
    await viewerSettingsApi(video.id).patch(
      { embedDomains: ["course.example.com", "*.partner.example"] },
      { headers: owner.headers },
    );

    const pirate = await thumbnail(video.playbackId, { origin: "https://pirate.example" });
    expect(pirate.status).toBe(403);
    expect(await errorOf(pirate)).toEqual({ error: SITE_REFUSED });
    expect((await thumbnail(video.playbackId, { referer: "https://course.example.com/lesson/1" })).status).toBe(302);
    expect((await thumbnail(video.playbackId, { origin: "https://www.partner.example" })).status).toBe(302);
    // The install's own watch page and embed.
    expect((await thumbnail(video.playbackId, { origin: "http://localhost:4000" })).status).toBe(302);
    expect((await thumbnail(video.playbackId)).status).toBe(302);
  });

  it("holds an extra playback ID to its video's restrictions, changes included", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    const extra = await api.v1
      .videos({ id: video.id })
      ["playback-ids"].post({ policy: "public" }, { headers: owner.headers });
    if (!extra.data) throw new Error("no playback ID");
    const pirate = { origin: "https://pirate.example" };
    expect((await thumbnail(extra.data.id, pirate)).status).toBe(302);

    await viewerSettingsApi(video.id).patch({ embedDomains: ["course.example.com"] }, { headers: owner.headers });

    expect((await thumbnail(extra.data.id, pirate)).status).toBe(403);
    expect((await thumbnail(extra.data.id, { origin: "https://course.example.com" })).status).toBe(302);
  });

  it("refuses networks outside the organization's allow list, unless the video opens it up", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });
    // Requests in the tests come from no socket, so their address is `unknown`: outside any list.
    await api.v1.organization.settings.patch({ ipAllowList: ["10.0.0.0/8"] }, { headers: owner.headers });

    const refused = await thumbnail(video.playbackId);
    expect(refused.status).toBe(403);
    expect(await errorOf(refused)).toEqual({ error: NETWORK_REFUSED });

    await viewerSettingsApi(video.id).patch({ ipAllowList: [] }, { headers: owner.headers });
    expect((await thumbnail(video.playbackId)).status).toBe(302);
  });

  it("applies to the playlists too, and not to the metadata the watch page loads on its server", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });
    await viewerSettingsApi(video.id).patch({ embedDomains: ["course.example.com"] }, { headers: owner.headers });
    const origin = { origin: "https://pirate.example" };

    const master = await app.handle(new Request(`${PLAYBACK}/${video.playbackId}/master.m3u8`, { headers: origin }));
    const metadata = await app.handle(new Request(`${PLAYBACK}/${video.playbackId}`, { headers: origin }));

    expect(master.status).toBe(403);
    expect(metadata.status).toBe(200);
  });
});

describe("resolveViewerSettings and ownHosts", () => {
  const org = {
    watchPageEnabled: false,
    embedEnabled: true,
    embedDomains: ["org.example"],
    ipAllowList: null,
    ipDenyList: ["10.0.0.1"],
    brandName: null,
    brandLogoUrl: null,
    brandAccentColor: "#000000",
    brandPlayerColor: "#ffffff",
    showViewCount: true,
  };

  it("fills in what the video leaves null from its organization", () => {
    const video = {
      access: "password" as const,
      watchPageEnabled: true,
      embedEnabled: null,
      embedDomains: [],
      ipAllowList: null,
      ipDenyList: null,
      callsToAction: [],
    };
    expect(resolveViewerSettings({ orgId: "org_1", video }, org)).toMatchObject({
      access: "password",
      watchPage: true,
      embed: true,
      embedDomains: [],
      ipAllowList: [],
      ipDenyList: ["10.0.0.1"],
      branding: { accentColor: "#000000", playerColor: "#ffffff" },
    });
    expect(resolveViewerSettings({ orgId: "org_1", video: null }, org)).toMatchObject({
      access: "token",
      watchPage: false,
      embedDomains: ["org.example"],
    });
  });

  it("knows this install's host names, skipping unset ones", () => {
    expect(
      ownHosts({
        APP_URL: "",
        API_PUBLIC_URL: "https://API.example.com",
        PLAYBACK_CDN_URL: undefined,
        TRUSTED_ORIGINS: ["https://app.example.com", "https://app.example.com"],
      }),
    ).toEqual(["api.example.com", "app.example.com"]);
  });
});

// Last: these tries use up the address's unlock budget for the rest of the file.
describe("POST /api/v1/playback/:playbackId/unlock", () => {
  it("trades the right password for a playback token, and refuses a wrong one (MKT-17)", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );
    const unlock = api.v1.playback({ playbackId: video.playbackId }).unlock;

    const wrong = await unlock.post({ password: "guess" });
    const right = await unlock.post({ password: "open sesame" });

    expect(wrong.status).toBe(403);
    expect(right.status).toBe(200);
    expect((await thumbnail(video.playbackId, {}, right.data?.token)).status).toBe(302);
  });

  it("answers 404 for a video without password access", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId, { visibility: "public" });
    await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );

    // A public video needs no password, so it has none to check.
    expect(
      (await api.v1.playback({ playbackId: video.playbackId }).unlock.post({ password: "open sesame" })).status,
    ).toBe(404);
  });

  it("unlocks an extra signed playback ID for that ID, and has no password for a public one", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );
    const ids = api.v1.videos({ id: video.id })["playback-ids"];
    const signed = await ids.post({ policy: "signed" }, { headers: owner.headers });
    const open = await ids.post({ policy: "public" }, { headers: owner.headers });
    if (!signed.data || !open.data) throw new Error("no playback ID");

    const right = await api.v1.playback({ playbackId: signed.data.id }).unlock.post({ password: "open sesame" });
    const none = await api.v1.playback({ playbackId: open.data.id }).unlock.post({ password: "open sesame" });

    expect(right.status).toBe(200);
    expect((await thumbnail(signed.data.id, {}, right.data?.token)).status).toBe(302);
    expect(none.status).toBe(404);
  });

  it("allows 10 tries a minute from one address", async () => {
    const owner = await createSession();
    const video = await seedVideo(owner.orgId);
    await viewerSettingsApi(video.id).patch(
      { access: "password", password: "open sesame" },
      { headers: owner.headers },
    );

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 11; attempt += 1) {
      statuses.push(
        (await api.v1.playback({ playbackId: video.playbackId }).unlock.post({ password: "guess" })).status,
      );
    }
    expect(statuses.at(-1)).toBe(429);
  });
});
