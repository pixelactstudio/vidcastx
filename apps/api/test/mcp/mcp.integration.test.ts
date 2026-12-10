/**
 * The MCP server at /mcp, driven the way an agent drives it: the official MCP
 * client over Streamable HTTP, against the in-process app.
 */
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { VideoIngestJobData } from "@vidcastx/queue/types";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { app } from "@server/app";
import { setIngestEnqueuer } from "@server/ingest/enqueue";
import { liveSettings } from "@server/live/settings";
import { mcpRateLimiter } from "@server/modules/mcp/rate-limit";
import { MCP_TOOLS } from "@server/modules/mcp/tools";
import { verifyPlaybackToken } from "@server/modules/v1/playback/token";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { eq } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";
import { aiUsage } from "@vidcastx/database/schema/ai-schema";
import { liveStreams } from "@vidcastx/database/schema/live-stream-schema";
import { transcripts, videoChapters, videoSummaries } from "@vidcastx/database/schema/transcript-schema";
import { videos } from "@vidcastx/database/schema/video-schema";
import { insertAsset, insertVideo } from "@vidcastx/testing/fixtures";

import { api, useTestApp } from "../helpers/app";
import { createSession } from "../helpers/auth";
import { insertLiveStream } from "../live/helpers";

const { storage } = useTestApp();

const MCP_URL = "http://localhost:4001/mcp";

/** Fields of the video row that must never reach a client. */
const INTERNAL_FIELDS = ["orgId", "uploaderId", "errorReason", "masterAccessUrl", "metadata"];

const VideoShape = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  visibility: z.string(),
  playbackId: z.string(),
});

const ingestJobs: VideoIngestJobData[] = [];
const openClients: Client[] = [];

beforeEach(async () => {
  await mcpRateLimiter.clear();
  ingestJobs.length = 0;
  setIngestEnqueuer((job) => {
    ingestJobs.push(job);
    return Promise.resolve();
  });
});

afterEach(async () => {
  await Promise.all(openClients.splice(0).map((client) => client.close()));
});

function routeToApp(url: string | URL, init?: RequestInit): Promise<Response> {
  return app.handle(new Request(url.toString(), init));
}

/** An MCP client connected to /mcp with these request headers. */
async function connect(headers: Record<string, string>): Promise<Client> {
  const client = new Client({ name: "vidcastx-tests", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    fetch: routeToApp,
    requestInit: { headers },
  });
  await client.connect(transport);
  openClients.push(client);
  return client;
}

async function createApiKey(cookieHeaders: { cookie: string }): Promise<string> {
  const { data, status } = await api.v1["api-keys"].post({ name: "MCP" }, { headers: cookieHeaders });
  if (status !== 200 || !data) throw new Error(`could not create API key (status ${String(status)})`);
  return data.secret;
}

/** An organization owner, their API key, and an MCP client authenticated with it. */
async function tenant() {
  const owner = await createSession();
  const key = await createApiKey(owner.headers);
  const client = await connect({ authorization: `Bearer ${key}` });
  return { owner, orgId: owner.orgId, key, client };
}

async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  return CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
}

/** The structured result of a call that must succeed. */
async function callOk(client: Client, name: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const result = await call(client, name, args);
  expect(result.isError ?? false, JSON.stringify(result.content)).toBe(false);
  if (!result.structuredContent) throw new Error(`${name} returned no structured content`);
  return result.structuredContent;
}

/** The text of a call that must fail as a tool error. */
async function callError(client: Client, name: string, args: Record<string, unknown>): Promise<string> {
  const result = await call(client, name, args);
  expect(result.isError).toBe(true);
  return result.content.map((part) => (part.type === "text" ? part.text : "")).join("\n");
}

async function insertReadyVideo(orgId: string, overrides?: Partial<typeof videos.$inferInsert>) {
  const video = await insertVideo(orgId, { status: "ready", duration: 120, ...overrides });
  await insertAsset(video.id, "hls_playlist", `processed/${orgId}/${video.id}/master.m3u8`);
  await insertAsset(video.id, "thumbnail", `thumbnails/${orgId}/${video.id}.jpg`);
  return video;
}

const SEGMENTS = [
  { start: 0, end: 4, text: "Welcome to the tour." },
  { start: 4, end: 9, text: "Here are the orange penguins." },
  { start: 9, end: 12, text: "Goodbye for now." },
];

async function insertTranscript(videoId: string) {
  await db.insert(transcripts).values({
    videoId,
    language: "en",
    status: "completed",
    content: SEGMENTS.map((segment) => segment.text).join(" "),
    segments: SEGMENTS,
  });
}

function expectNoInternalFields(value: unknown, orgId: string) {
  const json = JSON.stringify(value);
  for (const field of INTERNAL_FIELDS) expect(json).not.toContain(`"${field}"`);
  expect(json).not.toContain(`raw/${orgId}`);
}

function rawPost(headers: Record<string, string>, body: unknown): Promise<Response> {
  return app.handle(
    new Request(MCP_URL, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
      body: JSON.stringify(body),
    }),
  );
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "raw", version: "1.0.0" } },
};

/** API-17: the tools a client must not run without asking. */
const DESTRUCTIVE = new Set(["set_video_visibility", "upload_captions", "delete_captions"]);

const VTT = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nHello there\n";

describe("MCP server: connecting", () => {
  it("introduces itself and lists every tool, marking the ones that publish or remove something destructive", async () => {
    const { client } = await tenant();

    expect(client.getServerVersion()?.name).toBe("vidcastx");
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).toSorted()).toEqual(
      [
        "create_clip",
        "create_folder",
        "create_video_from_url",
        "delete_captions",
        "get_insights",
        "get_transcript",
        "get_video",
        "get_watch_link",
        "list_captions",
        "list_folders",
        "list_videos",
        "search_videos",
        "set_video_visibility",
        "translate_captions",
        "update_video",
        "upload_captions",
        "retry_video",
        "rerun_ai",
        "create_playback_token",
        "list_live_streams",
        "get_live_stream",
        "get_ai_usage",
      ].toSorted(),
    );
    for (const tool of tools) {
      expect(tool.annotations?.destructiveHint, tool.name).toBe(DESTRUCTIVE.has(tool.name));
      expect(tool.annotations?.readOnlyHint === true && DESTRUCTIVE.has(tool.name), tool.name).toBe(false);
      expect(tool.inputSchema.type).toBe("object");
      expect(tool.name).not.toMatch(/delete_video|trash/);
    }
    expect(MCP_TOOLS).toHaveLength(tools.length);
  });

  it("refuses a request without credentials, with a Bearer challenge", async () => {
    const response = await rawPost({}, INITIALIZE);
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    const body = z
      .object({ jsonrpc: z.literal("2.0"), error: z.object({ code: z.number(), message: z.string() }) })
      .parse(await response.json());
    expect(body.error.code).toBe(-32_000);
  });

  it("refuses an unknown or revoked API key", async () => {
    expect((await rawPost({ authorization: "Bearer vcx_live_not-a-real-key" }, INITIALIZE)).status).toBe(401);

    const owner = await createSession();
    const key = await createApiKey(owner.headers);
    const { data } = await api.v1["api-keys"].get({ headers: owner.headers });
    const id = data?.keys[0]?.id ?? "";
    await api.v1["api-keys"]({ id }).delete(undefined, { headers: owner.headers });
    expect((await rawPost({ authorization: `Bearer ${key}` }, INITIALIZE)).status).toBe(401);
  });

  it("does not connect an MCP client without credentials", async () => {
    await expect(connect({})).rejects.toThrow();
  });

  it("refuses a browser page from an untrusted origin", async () => {
    const owner = await createSession();
    const response = await rawPost({ ...owner.headers, origin: "https://evil.example" }, INITIALIZE);
    expect(response.status).toBe(403);
  });

  it("answers initialize for a trusted origin's session", async () => {
    const owner = await createSession();
    const response = await rawPost({ ...owner.headers, origin: "http://localhost:4000" }, INITIALIZE);
    expect(response.status).toBe(200);
    const body = z
      .object({ result: z.object({ serverInfo: z.object({ name: z.string() }) }) })
      .parse(await response.json());
    expect(body.result.serverInfo.name).toBe("vidcastx");
  });

  it("offers no SSE stream and keeps no session", async () => {
    const get = await app.handle(new Request(MCP_URL, { headers: { accept: "text/event-stream" } }));
    expect(get.status).toBe(405);
    expect(get.headers.get("allow")).toBe("POST");
    expect((await app.handle(new Request(MCP_URL, { method: "DELETE" }))).status).toBe(405);
  });

  it("rate-limits a client that sends too many requests", async () => {
    const statuses: number[] = [];
    for (let attempt = 0; attempt < 121; attempt++) statuses.push((await rawPost({}, INITIALIZE)).status);

    expect(statuses.slice(0, 120).every((status) => status === 401)).toBe(true);
    expect(statuses[120]).toBe(429);
  });

  it("acts for a signed-in session's organization, whatever its role", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const video = await insertReadyVideo(owner.orgId, { title: "Team video" });
    const client = await connect(member.headers);

    const listed = await callOk(client, "list_videos", {});
    expect(
      z
        .array(VideoShape)
        .parse(listed.videos)
        .map((v) => v.id),
    ).toEqual([video.id]);
  });
});

describe("MCP tools", () => {
  it("search_videos finds the moment a phrase is spoken, only in the caller's organization", async () => {
    const { client, orgId } = await tenant();
    const video = await insertReadyVideo(orgId, { title: "Zoo tour" });
    await insertTranscript(video.id);
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId, { title: "Other zoo" });
    await insertTranscript(foreign.id);

    const found = await callOk(client, "search_videos", { query: "orange penguins" });

    expect(found.mode).toBe("text");
    expect(found.results).toEqual([
      expect.objectContaining({
        videoId: video.id,
        title: "Zoo tour",
        startSeconds: 4,
        endSeconds: 9,
        snippet: "Here are the orange penguins.",
      }),
    ]);
  });

  it("list_videos filters, pages with a cursor and leaves out the trash and internal fields", async () => {
    const { client, orgId } = await tenant();
    const oldest = await insertReadyVideo(orgId, { title: "First", createdAt: new Date("2026-01-01T00:00:00Z") });
    const middle = await insertReadyVideo(orgId, { title: "Second", createdAt: new Date("2026-01-02T00:00:00Z") });
    const draft = await insertVideo(orgId, { title: "Draft", createdAt: new Date("2026-01-03T00:00:00Z") });
    await insertVideo(orgId, { title: "Trashed", deletedAt: new Date() });
    const other = await createSession();
    await insertReadyVideo(other.orgId, { title: "Not mine" });

    const all = await callOk(client, "list_videos", {});
    expect(all.total).toBe(3);
    expect(
      z
        .array(VideoShape)
        .parse(all.videos)
        .map((v) => v.id),
    ).toEqual([draft.id, middle.id, oldest.id]);
    expectNoInternalFields(all, orgId);

    const ready = await callOk(client, "list_videos", { status: "ready" });
    expect(
      z
        .array(VideoShape)
        .parse(ready.videos)
        .map((v) => v.id),
    ).toEqual([middle.id, oldest.id]);

    const firstPage = await callOk(client, "list_videos", { limit: 2 });
    expect(
      z
        .array(VideoShape)
        .parse(firstPage.videos)
        .map((v) => v.id),
    ).toEqual([draft.id, middle.id]);
    const cursor = z.string().parse(firstPage.nextCursor);
    const secondPage = await callOk(client, "list_videos", { limit: 2, cursor });
    expect(
      z
        .array(VideoShape)
        .parse(secondPage.videos)
        .map((v) => v.id),
    ).toEqual([oldest.id]);
    expect(secondPage.nextCursor).toBeNull();

    const before = await callOk(client, "list_videos", { createdBefore: "2026-01-02T00:00:00Z" });
    expect(
      z
        .array(VideoShape)
        .parse(before.videos)
        .map((v) => v.id),
    ).toEqual([oldest.id]);

    expect(await callError(client, "list_videos", { cursor: "not-a-cursor" })).toContain("Invalid cursor");
  });

  it("get_video returns the public shape and refuses another organization's video", async () => {
    const { client, orgId } = await tenant();
    const video = await insertReadyVideo(orgId, { title: "Mine", errorReason: "ffmpeg exited with /tmp/x" });
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId, { title: "Theirs" });

    const got = await callOk(client, "get_video", { videoId: video.id });
    expect(VideoShape.parse(got)).toEqual(
      expect.objectContaining({ id: video.id, title: "Mine", status: "ready", playbackId: video.playbackId }),
    );
    expect(got.playbackUrl).toBe(`http://localhost:4001/api/v1/playback/${video.playbackId}/master.m3u8`);
    expectNoInternalFields(got, orgId);
    expect(JSON.stringify(got)).not.toContain("ffmpeg");

    expect(await callError(client, "get_video", { videoId: foreign.id })).toBe("Video not found");
    expect(await callError(client, "get_video", { videoId: "not-an-id" })).toContain("Invalid arguments");
  });

  it("get_transcript returns the whole transcript or the segments of a stretch", async () => {
    const { client, orgId } = await tenant();
    const video = await insertReadyVideo(orgId);
    await insertTranscript(video.id);
    const silent = await insertReadyVideo(orgId);
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId);
    await insertTranscript(foreign.id);

    const whole = await callOk(client, "get_transcript", { videoId: video.id });
    expect(whole).toEqual({
      videoId: video.id,
      language: "en",
      text: "Welcome to the tour. Here are the orange penguins. Goodbye for now.",
      segments: SEGMENTS,
    });

    const stretch = await callOk(client, "get_transcript", { videoId: video.id, from: 5, to: 10 });
    expect(stretch.text).toBe("Here are the orange penguins. Goodbye for now.");
    expect(stretch.segments).toEqual(SEGMENTS.slice(1));

    expect(await callError(client, "get_transcript", { videoId: video.id, from: 10, to: 5 })).toContain("after");
    expect(await callError(client, "get_transcript", { videoId: silent.id })).toContain("no transcript");
    expect(await callError(client, "get_transcript", { videoId: foreign.id })).toBe("Video not found");
  });

  it("get_insights returns the summary, topics and chapters", async () => {
    const { client, orgId } = await tenant();
    const video = await insertReadyVideo(orgId);
    await insertTranscript(video.id);
    await db.insert(videoSummaries).values({
      videoId: video.id,
      shortSummary: "A zoo tour.",
      mediumSummary: "A short tour of the zoo, ending with the orange penguins.",
      keyPoints: ["Penguins can be orange"],
      topics: ["zoo", "penguins"],
    });
    await db.insert(videoChapters).values([
      { videoId: video.id, timestamp: 0, endTimestamp: 4, title: "Welcome" },
      { videoId: video.id, timestamp: 4, endTimestamp: null, title: "Orange penguins" },
    ]);
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId);

    const insights = await callOk(client, "get_insights", { videoId: video.id });
    expect(insights).toEqual({
      videoId: video.id,
      status: "disabled",
      language: "en",
      summary: {
        short: "A zoo tour.",
        text: "A short tour of the zoo, ending with the orange penguins.",
        keyPoints: ["Penguins can be orange"],
      },
      topics: ["zoo", "penguins"],
      chapters: [
        { start: 0, end: 4, title: "Welcome" },
        { start: 4, end: null, title: "Orange penguins" },
      ],
      aiTags: [],
      extraction: null,
    });
    expectNoInternalFields(insights, orgId);

    expect(await callError(client, "get_insights", { videoId: foreign.id })).toBe("Video not found");
  });

  it("get_watch_link starts at the moment and unlocks a private video with a token", async () => {
    const { client, orgId } = await tenant();
    const open = await insertReadyVideo(orgId, { visibility: "public" });
    const secret = await insertReadyVideo(orgId, { visibility: "private" });

    const publicLink = await callOk(client, "get_watch_link", { videoId: open.id, atSeconds: 42.7 });
    expect(publicLink).toEqual({
      videoId: open.id,
      url: `http://localhost:4000/v/${open.playbackId}?t=42`,
      atSeconds: 42,
      expiresAt: null,
    });

    const privateLink = await callOk(client, "get_watch_link", { videoId: secret.id, atSeconds: 90 });
    const url = new URL(z.string().parse(privateLink.url));
    expect(`${url.origin}${url.pathname}`).toBe(`http://localhost:4000/v/${secret.playbackId}`);
    expect(url.searchParams.get("t")).toBe("90");
    expect(await verifyPlaybackToken(url.searchParams.get("token") ?? "", secret)).toBe(true);
    const expiresAt = new Date(z.string().parse(privateLink.expiresAt)).getTime();
    expect(expiresAt - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);

    const fromStart = await callOk(client, "get_watch_link", { videoId: open.id });
    expect(fromStart.url).toBe(`http://localhost:4000/v/${open.playbackId}`);
  });

  it("get_watch_link refuses a video that cannot play, a moment past its end and another organization's video", async () => {
    const { client, orgId } = await tenant();
    const processing = await insertVideo(orgId, { status: "processing" });
    const trashed = await insertReadyVideo(orgId, { deletedAt: new Date() });
    const short = await insertReadyVideo(orgId, { duration: 30 });
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId, { visibility: "private" });

    expect(await callError(client, "get_watch_link", { videoId: processing.id })).toContain("not ready");
    expect(await callError(client, "get_watch_link", { videoId: trashed.id })).toContain("trash");
    expect(await callError(client, "get_watch_link", { videoId: short.id, atSeconds: 31 })).toContain("past the end");
    expect(await callError(client, "get_watch_link", { videoId: foreign.id })).toBe("Video not found");
  });

  it("create_video_from_url creates a draft in the caller's organization and queues the fetch", async () => {
    const { client, orgId } = await tenant();

    const created = await callOk(client, "create_video_from_url", {
      url: "https://media.example.com/talks/keynote.mp4",
      title: "Keynote",
    });
    const video = VideoShape.parse(created);
    expect(video).toEqual(expect.objectContaining({ title: "Keynote", status: "draft", visibility: "private" }));
    expectNoInternalFields(created, orgId);

    const [row] = await db.select({ orgId: videos.orgId }).from(videos).where(eq(videos.id, video.id));
    expect(row?.orgId).toBe(orgId);
    expect(ingestJobs).toEqual([{ videoId: video.id, orgId, url: "https://media.example.com/talks/keynote.mp4" }]);

    const untitled = VideoShape.parse(
      await callOk(client, "create_video_from_url", { url: "https://media.example.com/clips/intro.mov" }),
    );
    expect(untitled.title).toBe("intro.mov");
  });

  it("create_clip queues a clip of a ready video and refuses one whose source is gone", async () => {
    const { client, orgId } = await tenant();
    const parent = await insertReadyVideo(orgId, { title: "Keynote" });
    storage().objects.add(`raw/${orgId}/${parent.id}.mp4`);

    const created = await callOk(client, "create_clip", { videoId: parent.id, start: 10, end: 25 });
    const clip = VideoShape.parse(created);
    expect(clip).toEqual(expect.objectContaining({ title: "Keynote (clip)", status: "queued" }));
    expect(created).toEqual(expect.objectContaining({ clipOf: parent.id, clipStart: 10, clipEnd: 25 }));
    expectNoInternalFields(created, orgId);

    const gone = await insertReadyVideo(orgId, { sourceDeletedAt: new Date() });
    expect(await callError(client, "create_clip", { videoId: gone.id, start: 0, end: 5 })).toContain(
      "no longer stored",
    );
    expect(await callError(client, "create_clip", { videoId: parent.id, start: 5, end: 5.5 })).toContain("at least");
  });

  it("create_video_from_url refuses a URL that is not http(s)", async () => {
    const { client } = await tenant();

    expect(await callError(client, "create_video_from_url", { url: "ftp://media.example.com/a.mp4" })).toBe(
      "url must use http or https",
    );
    expect(await callError(client, "create_video_from_url", { url: "not a url" })).toBe("url is not a valid URL");
    expect(ingestJobs).toEqual([]);
  });

  it("update_video lets a member change only the videos they uploaded", async () => {
    const owner = await createSession();
    const member = await createSession({ role: "member", orgId: owner.orgId });
    const theirs = await insertReadyVideo(owner.orgId, { title: "Board meeting", visibility: "private" });
    const mine = await insertReadyVideo(owner.orgId, { title: "My clip", uploaderId: member.userId });
    const client = await connect(member.headers);

    expect(await callError(client, "set_video_visibility", { videoId: theirs.id, visibility: "public" })).toContain(
      "only the videos they uploaded",
    );
    const updated = await callOk(client, "update_video", { videoId: mine.id, title: "My better clip" });
    expect(updated.title).toBe("My better clip");
  });

  it("update_video changes the title, description, folder and own data, only in the caller's organization", async () => {
    const { client, orgId } = await tenant();
    const video = await insertReadyVideo(orgId, { title: "Old", description: "Old text", visibility: "private" });
    const folder = await callOk(client, "create_folder", { name: "Interviews" });
    const other = await createSession();
    const foreign = await insertReadyVideo(other.orgId, { title: "Theirs" });

    const updated = await callOk(client, "update_video", {
      videoId: video.id,
      title: "New",
      description: null,
      folderId: folder.id,
      externalId: "rec_1",
      passthrough: '{"a":1}',
    });
    expect(VideoShape.parse(updated)).toEqual(
      expect.objectContaining({ id: video.id, title: "New", description: null, visibility: "private" }),
    );
    expect(updated).toEqual(
      expect.objectContaining({ folderId: folder.id, externalId: "rec_1", passthrough: '{"a":1}' }),
    );
    expectNoInternalFields(updated, orgId);

    // API-17: visibility is not one of update_video's fields; it is dropped, so nothing is left to change.
    expect(await callError(client, "update_video", { videoId: video.id, visibility: "public" })).toContain(
      "at least one",
    );
    const published = await callOk(client, "set_video_visibility", { videoId: video.id, visibility: "public" });
    expect(published.visibility).toBe("public");
    expect(published.playbackPolicy).toBe("public");

    const titleOnly = await callOk(client, "update_video", { videoId: video.id, title: "Newer" });
    expect(VideoShape.parse(titleOnly)).toEqual(expect.objectContaining({ title: "Newer", visibility: "public" }));
    expect(await callError(client, "set_video_visibility", { videoId: foreign.id, visibility: "public" })).toBe(
      "Video not found",
    );

    expect(await callError(client, "update_video", { videoId: video.id })).toContain("at least one");
    expect(await callError(client, "update_video", { videoId: foreign.id, title: "Hijacked" })).toBe("Video not found");
    const [theirs] = await db.select({ title: videos.title }).from(videos).where(eq(videos.id, foreign.id));
    expect(theirs?.title).toBe("Theirs");
  });

  it("list_folders and create_folder file videos, and create_video_from_url takes a folder and the folder's default", async () => {
    const { client, orgId } = await tenant();
    const parent = await callOk(client, "create_folder", { name: "Customers", description: "Calls" });
    expect(parent).toEqual(expect.objectContaining({ name: "Customers", parentId: null, defaultVideoPrivate: true }));
    const child = await callOk(client, "create_folder", { name: "Acme", parentId: parent.id });
    expect(await callError(client, "create_folder", { name: "Lost", parentId: "fld_missing" })).toBe(
      "Parent folder not found",
    );

    const root = await callOk(client, "list_folders", {});
    expect(root.folders).toEqual([expect.objectContaining({ id: parent.id, name: "Customers", subfolderCount: 1 })]);
    const inside = await callOk(client, "list_folders", { parentId: parent.id });
    expect(inside.folders).toEqual([expect.objectContaining({ id: child.id, name: "Acme", videoCount: 0 })]);
    expect(await callError(client, "list_folders", { parentId: "fld_missing" })).toBe("Folder not found");

    const created = await callOk(client, "create_video_from_url", {
      url: "https://media.example.com/call.mp4",
      folderId: child.id,
      description: "First call",
      externalId: "crm_42",
    });
    expect(created).toEqual(
      expect.objectContaining({
        folderId: child.id,
        description: "First call",
        externalId: "crm_42",
        visibility: "private",
      }),
    );
    expectNoInternalFields(created, orgId);

    const other = await tenant();
    expect(await callError(other.client, "list_folders", { parentId: parent.id })).toBe("Folder not found");
    expect(
      await callError(other.client, "create_video_from_url", {
        url: "https://media.example.com/x.mp4",
        folderId: child.id,
      }),
    ).toBe("Folder not found");
  });

  it("caption tools list, upload, delete and translate, writing only for owners and admins", async () => {
    const { client, owner } = await tenant();
    const video = await insertReadyVideo(owner.orgId);

    expect(await callOk(client, "list_captions", { videoId: video.id })).toEqual({ videoId: video.id, captions: [] });
    const track = await callOk(client, "upload_captions", { videoId: video.id, language: "en", vtt: VTT });
    expect(track).toEqual(expect.objectContaining({ language: "en", label: "English", source: "uploaded" }));
    expectNoInternalFields(track, owner.orgId);
    const listed = await callOk(client, "list_captions", { videoId: video.id });
    expect(listed.captions).toEqual([expect.objectContaining({ language: "en", source: "uploaded" })]);
    expect(await callError(client, "upload_captions", { videoId: video.id, language: "fr", vtt: "not captions" })).toBe(
      "Captions must be a WebVTT file starting with WEBVTT",
    );
    // No LLM in the test server.
    expect(await callError(client, "translate_captions", { videoId: video.id, languages: ["fr"] })).toBe(
      "AI translation is not configured on this server",
    );

    const member = await createSession({ role: "member", orgId: owner.orgId });
    const memberClient = await connect(member.headers);
    expect(await callOk(memberClient, "list_captions", { videoId: video.id })).toEqual(
      expect.objectContaining({ captions: [expect.objectContaining({ language: "en" })] }),
    );
    for (const [name, args] of [
      ["upload_captions", { videoId: video.id, language: "de", vtt: VTT }],
      ["delete_captions", { videoId: video.id, language: "en" }],
      ["translate_captions", { videoId: video.id, languages: ["fr"] }],
    ] as const) {
      expect(await callError(memberClient, name, args), name).toBe("This needs an owner or admin role");
    }

    const stranger = await tenant();
    expect(await callError(stranger.client, "list_captions", { videoId: video.id })).toBe("Video not found");
    expect(await callError(stranger.client, "delete_captions", { videoId: video.id, language: "en" })).toBe(
      "Video not found",
    );

    expect(await callOk(client, "delete_captions", { videoId: video.id, language: "en" })).toEqual({
      videoId: video.id,
      language: "en",
      status: "deleted",
    });
    expect(await callError(client, "delete_captions", { videoId: video.id, language: "en" })).toBe(
      "Caption track not found",
    );
  });

  it("retry_video queues a failed video again from its kept source (TX-06)", async () => {
    const { client, orgId } = await tenant();
    const failed = await insertVideo(orgId, { status: "failed", errorReason: "ffmpeg exited 1" });
    if (failed.masterAccessUrl) storage().objects.add(failed.masterAccessUrl);
    const ready = await insertReadyVideo(orgId);

    const retried = await callOk(client, "retry_video", { videoId: failed.id });
    expect(VideoShape.parse(retried)).toEqual(expect.objectContaining({ id: failed.id, status: "queued" }));
    expect(await callError(client, "retry_video", { videoId: ready.id })).toBe("The video is ready, not failed");
  });

  it("rerun_ai refuses without AI on the server and for members", async () => {
    const { client, owner } = await tenant();
    const video = await insertReadyVideo(owner.orgId);

    // No AI provider in the test server.
    expect(await callError(client, "rerun_ai", { videoId: video.id })).toBe("AI is not configured on this server");
    const member = await connect((await createSession({ role: "member", orgId: owner.orgId })).headers);
    expect(await callError(member, "rerun_ai", { videoId: video.id })).toBe("This needs an owner or admin role");
    const stranger = await tenant();
    expect(await callError(stranger.client, "rerun_ai", { videoId: video.id })).toBe("Video not found");
  });

  it("create_playback_token mints a token and the playlist URL that carries it", async () => {
    const { client, orgId } = await tenant();
    const secret = await insertReadyVideo(orgId, { visibility: "private" });

    const minted = await callOk(client, "create_playback_token", { videoId: secret.id, ttlSeconds: 600 });
    const token = z.string().parse(minted.token);
    expect(await verifyPlaybackToken(token, secret)).toBe(true);
    expect(z.string().parse(minted.playbackUrl)).toContain(`/api/v1/playback/${secret.playbackId}/`);
    expect(z.string().parse(minted.playbackUrl)).toContain(`token=${token}`);
    const expiresAt = new Date(z.string().parse(minted.expiresAt)).getTime();
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(600 * 1000);
    expectNoInternalFields(minted, orgId);

    expect(await callError(client, "create_playback_token", { videoId: secret.id, ttlSeconds: 100_000_000 })).toContain(
      "longer than this server allows",
    );
    const stranger = await tenant();
    expect(await callError(stranger.client, "create_playback_token", { videoId: secret.id })).toBe("Video not found");
  });

  it("list_live_streams and get_live_stream show the organization's streams without keys", async () => {
    const { client, orgId } = await tenant();
    expect(await callError(client, "list_live_streams", {})).toBe("Live streaming is not enabled on this server");

    liveSettings.enabled = true;
    try {
      const stream = await insertLiveStream(orgId);
      const other = await createSession();
      const foreign = await insertLiveStream(other.orgId);

      const second = await insertLiveStream(orgId);
      const firstPage = await callOk(client, "list_live_streams", { limit: 1 });
      expect(firstPage.total).toBe(2);
      const nextPage = await callOk(client, "list_live_streams", { limit: 1, cursor: firstPage.nextCursor });
      expect(
        [firstPage, nextPage]
          .flatMap((page) => z.array(z.object({ id: z.string() })).parse(page.liveStreams))
          .map((s) => s.id)
          .toSorted(),
      ).toEqual([stream.id, second.id].toSorted());
      await db.delete(liveStreams).where(eq(liveStreams.id, second.id));

      const listed = await callOk(client, "list_live_streams", {});
      expect(listed.total).toBe(1);
      expect(listed.liveStreams).toEqual([expect.objectContaining({ id: stream.id, status: stream.status })]);
      expect(JSON.stringify(listed)).not.toMatch(/streamKey|stream_key/);

      const one = await callOk(client, "get_live_stream", { liveStreamId: stream.id });
      expect(one).toEqual(expect.objectContaining({ id: stream.id, health: null }));
      expectNoInternalFields(one, orgId);
      expect(await callError(client, "get_live_stream", { liveStreamId: foreign.id })).toBe("Live stream not found");
    } finally {
      liveSettings.enabled = false;
    }
  });

  it("get_ai_usage reports the month's AI spend for the caller's organization", async () => {
    const { client, orgId } = await tenant();
    await db.insert(aiUsage).values({ orgId, stage: "transcribe", provider: "openai-compatible", audioSeconds: 120 });

    const usage = await callOk(client, "get_ai_usage", {});
    expect(usage).toEqual(
      expect.objectContaining({ runs: 1, audioSeconds: 120, limitReached: null, byStage: [expect.anything()] }),
    );
    expect(await callOk(client, "get_ai_usage", { month: "2020-01" })).toEqual(
      expect.objectContaining({ month: "2020-01", runs: 0 }),
    );
    expect(await callError(client, "get_ai_usage", { month: "2020-13" })).toBe("month must be YYYY-MM");

    const stranger = await tenant();
    expect(await callOk(stranger.client, "get_ai_usage", {})).toEqual(expect.objectContaining({ runs: 0 }));
  });

  it("reports an unknown tool as a protocol error", async () => {
    const { client } = await tenant();
    await expect(client.callTool({ name: "delete_video", arguments: { videoId: "vid_x" } })).rejects.toThrow(
      /Unknown tool/,
    );
  });
});
