import { resolveAiConfig, setAiConfig } from "@server/ai/config";
import { scheduleVideoAi, setVideoAiEnqueuer } from "@server/ai/schedule";
import { resolveOrgDefaults } from "@server/modules/v1/organization-settings/service";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { insertAsset, insertFolder, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "./helpers/app";
import { createSession } from "./helpers/auth";
import { useLiveEnabled } from "./live/helpers";

useTestApp();
useLiveEnabled();

const settingsApi = api.v1.organization.settings;

/** Columns that must never reach a client. */
const INTERNAL_FIELDS = ["orgId", "createdAt"];

describe("GET /api/v1/organization/settings", () => {
  it("creates the settings with their defaults on first read, for any member", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });

    const { data, status } = await settingsApi.get({ headers: member.headers });
    expect(status).toBe(200);
    expect(data).toMatchObject({
      defaultVisibility: "private",
      defaultFolderId: null,
      aiEnabled: true,
      captionLanguages: null,
      trashRetentionDays: null,
      playbackTokenTtlSeconds: null,
      liveLatency: "standard",
      liveRecordingEnabled: true,
      brandName: null,
      instanceDefaults: { trashRetentionDays: 30, playbackTokenTtlSeconds: 3600 },
    });
    for (const field of INTERNAL_FIELDS) expect(Object.keys(data ?? {})).not.toContain(field);
  });

  it("needs a signed-in caller", async () => {
    const { status } = await settingsApi.get();
    expect(status).toBe(401);
  });
});

describe("PATCH /api/v1/organization/settings", () => {
  it("lets owners and admins change only what they send, and null restore the server default", async () => {
    const owner = await createSession();
    const admin = await createSession({ role: "admin", orgId: owner.orgId });

    const first = await settingsApi.patch(
      { defaultVisibility: "public", captionLanguages: ["de", "de", "pt-BR"], trashRetentionDays: 7 },
      { headers: admin.headers },
    );
    expect(first.status).toBe(200);
    expect(first.data).toMatchObject({
      defaultVisibility: "public",
      captionLanguages: ["de", "pt-BR"],
      trashRetentionDays: 7,
      aiEnabled: true,
    });

    const second = await settingsApi.patch({ trashRetentionDays: null }, { headers: owner.headers });
    expect(second.data).toMatchObject({ defaultVisibility: "public", trashRetentionDays: null });
  });

  it("returns the encoding preset it stored", async () => {
    const { headers } = await createSession();
    const { data } = await settingsApi.patch({ encodingPreset: "high" }, { headers });
    expect(data?.encodingPreset).toBe("high");
  });

  it("is forbidden for members", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const { status } = await settingsApi.patch({ aiEnabled: false }, { headers: member.headers });
    expect(status).toBe(403);
  });

  it("refuses another organization's folder and values out of range", async () => {
    const session = await createSession();
    const other = await createSession();
    const foreign = await insertFolder(other.orgId);

    const folder = await settingsApi.patch({ defaultFolderId: foreign.id }, { headers: session.headers });
    expect(folder.status).toBe(400);
    const days = await settingsApi.patch({ trashRetentionDays: 0 }, { headers: session.headers });
    expect(days.status).toBe(400);
    const colour = await settingsApi.patch({ brandAccentColor: "red" }, { headers: session.headers });
    expect(colour.status).toBe(400);
    const dvr = await settingsApi.patch({ liveDvrWindowSeconds: 10 * 24 * 3600 }, { headers: session.headers });
    expect(dvr.status).toBe(400);
  });

  it("stores the viewer page switches, embed domains and address lists, normalized (CFGO-12, MKT-03, MKT-06)", async () => {
    const session = await createSession();

    const { data, status } = await settingsApi.patch(
      {
        watchPageEnabled: false,
        embedDomains: ["Example.COM", "example.com", "*.acme.io"],
        ipAllowList: ["10.0.0.0/8", " 10.0.0.0/8 "],
        ipDenyList: ["2001:db8::/32"],
        brandPlayerColor: "#ff5500",
      },
      { headers: session.headers },
    );

    expect(status).toBe(200);
    expect(data).toMatchObject({
      watchPageEnabled: false,
      embedEnabled: true,
      embedDomains: ["example.com", "*.acme.io"],
      ipAllowList: ["10.0.0.0/8"],
      ipDenyList: ["2001:db8::/32"],
      brandPlayerColor: "#ff5500",
    });
    const domain = await settingsApi.patch({ embedDomains: ["https://example.com"] }, { headers: session.headers });
    expect(domain.status).toBe(400);
    const address = await settingsApi.patch({ ipDenyList: ["office"] }, { headers: session.headers });
    expect(address.status).toBe(400);
  });

  it("keeps each organization's settings to itself", async () => {
    const one = await createSession();
    const two = await createSession();
    await settingsApi.patch({ brandName: "One" }, { headers: one.headers });
    const { data } = await settingsApi.get({ headers: two.headers });
    expect(data?.brandName).toBeNull();
  });
});

describe("defaults applied to new videos and live streams", () => {
  it("gives a new video the organization's visibility and folder unless the request names them", async () => {
    const session = await createSession();
    const folder = await insertFolder(session.orgId);
    await settingsApi.patch({ defaultVisibility: "public", defaultFolderId: folder.id }, { headers: session.headers });

    const { data: defaulted } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4" },
      { headers: session.headers },
    );
    expect(defaulted?.data).toMatchObject({ visibility: "public", folderId: folder.id });

    const { data: explicit } = await api.v1.videos.post(
      { filename: "clip.mp4", contentType: "video/mp4", visibility: "private" },
      { headers: session.headers },
    );
    expect(explicit?.data).toMatchObject({ visibility: "private" });
  });

  it("gives a new live stream the organization's live defaults", async () => {
    const session = await createSession();
    await settingsApi.patch(
      {
        defaultVisibility: "public",
        liveLatency: "low",
        liveDvrWindowSeconds: 600,
        liveRecordingEnabled: false,
        liveReconnectWindowSeconds: 30,
      },
      { headers: session.headers },
    );

    const { data, status } = await api.v1["live-streams"].post({ name: "Keynote" }, { headers: session.headers });
    expect(status).toBe(200);
    expect(data).toMatchObject({
      visibility: "public",
      latency: "low",
      dvrWindowSeconds: 600,
      recordingEnabled: false,
      reconnectWindowSeconds: 30,
    });
  });

  it("mints playback tokens for the organization's default lifetime", async () => {
    const session = await createSession();
    await settingsApi.patch({ playbackTokenTtlSeconds: 600 }, { headers: session.headers });
    const video = await insertVideo(session.orgId, { status: "ready" });

    const before = Date.now();
    const { data } = await api.v1.videos({ id: video.id })["playback-token"].post({}, { headers: session.headers });
    const lifetime = new Date(data?.expiresAt ?? 0).getTime() - before;
    expect(lifetime).toBeGreaterThan(590_000);
    expect(lifetime).toBeLessThan(610_000);
  });

  it("resolves the same defaults inside and outside a transaction, creating the row once", async () => {
    const session = await createSession();
    const [first, second] = await Promise.all([resolveOrgDefaults(session.orgId), resolveOrgDefaults(session.orgId)]);
    expect(first).toEqual(second);
  });
});

/** A ready video with a speech track, so an AI run can be planned for it. */
async function readyVideo(orgId: string) {
  const video = await insertVideo(orgId, { status: "ready" });
  await insertAsset(video.id, "audio", `audio/${orgId}/${video.id}.mp3`);
  return video;
}

describe("AI settings", () => {
  let enqueued: string[] = [];
  beforeEach(() => {
    enqueued = [];
    setVideoAiEnqueuer((data) => {
      enqueued.push(data.videoId);
      return Promise.resolve();
    });
    setAiConfig(
      resolveAiConfig({
        AI_STT_BASE_URL: "http://stt.invalid",
        ANTHROPIC_API_KEY: "sk-ant-test",
        AI_CAPTION_LANGUAGES: "es",
      }),
    );
  });
  afterEach(() => {
    setAiConfig({ stt: null, llm: null, embeddings: null });
  });

  it("starts no run for an organization that turned AI off", async () => {
    const session = await createSession();
    await settingsApi.patch({ aiEnabled: false }, { headers: session.headers });
    const video = await readyVideo(session.orgId);

    expect(await scheduleVideoAi(video.id)).toEqual({ ok: false, reason: "org_disabled" });
    expect(enqueued).toEqual([]);
    const rerun = await api.v1.videos({ id: video.id }).ai.rerun.post({}, { headers: session.headers });
    expect(rerun.status).toBe(409);
  });

  it("plans only the stages the organization keeps", async () => {
    const session = await createSession();
    await settingsApi.patch(
      { aiChapters: false, aiSummary: false, aiTranslation: false },
      { headers: session.headers },
    );
    const video = await readyVideo(session.orgId);

    expect(await scheduleVideoAi(video.id)).toEqual({ ok: true, stages: ["transcribe"] });
    expect(enqueued).toEqual([video.id]);
  });

  it("translates into the organization's languages instead of the server's", async () => {
    const session = await createSession();
    await settingsApi.patch({ captionLanguages: ["fr", "de"] }, { headers: session.headers });
    const video = await readyVideo(session.orgId);

    expect(await scheduleVideoAi(video.id)).toEqual({
      ok: true,
      stages: ["transcribe", "generate_metadata", "translate"],
    });
    const { data } = await api.v1.videos({ id: video.id }).insights.get({ headers: session.headers });
    const translations = data?.stages.filter((stage) => stage.stage === "translate") ?? [];
    expect(translations).toHaveLength(2);
  });
});
