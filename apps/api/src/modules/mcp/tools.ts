import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { Principal } from "@server/auth/principal";
import { ErrorCode, McpError } from "@modelcontextprotocol/sdk/types.js";
import { videoInsights, videoTranscript } from "@server/ai/read";
import { searchLibrary } from "@server/ai/search";
import { canManage } from "@server/auth/principal";
import { startIngest } from "@server/ingest/enqueue";
import { signPlaybackToken } from "@server/modules/v1/playback/token";
import { emitVideoEvent } from "@server/modules/v1/videos/events";
import { decodeListCursor } from "@server/modules/v1/videos/list-cursor";
import { presentVideo } from "@server/modules/v1/videos/presenter";
import { VideoService } from "@server/modules/v1/videos/service";
import { z } from "zod";

import { videoStatusEnum } from "@vidcastx/database/schema/video-schema";

import { toInputSchema } from "./input-schema";
import { segmentsInRange } from "./transcript-range";
import { appUrl, watchUrl } from "./watch-link";

/** Who is calling: every tool acts for this principal's organization, with its rights. */
export interface ToolContext {
  principal: Principal;
}

type ToolOutcome = { ok: true; data: Record<string, unknown> } | { ok: false; error: string };

/** A tool as the MCP server serves it: what `tools/list` shows, and how `tools/call` runs it. */
export interface McpTool {
  descriptor: Tool;
  call: (args: unknown, context: ToolContext) => Promise<CallToolResult>;
}

interface ToolHints {
  readOnlyHint: boolean;
  idempotentHint: boolean;
  /** True when the tool reaches outside Vidcastx (fetching a URL). */
  openWorldHint: boolean;
}

interface ToolSpec<Schema extends z.ZodObject> {
  name: string;
  title: string;
  description: string;
  input: Schema;
  hints: ToolHints;
  run: (input: z.infer<Schema>, context: ToolContext) => Promise<ToolOutcome>;
}

/** Lifetime of the playback token in a watch link to a private video: one day. */
export const WATCH_LINK_TTL_SECONDS = 24 * 60 * 60;

const VIDEO_NOT_FOUND = "Video not found";

function ok(data: Record<string, unknown>): ToolOutcome {
  return { ok: true, data };
}

function refuse(error: string): ToolOutcome {
  return { ok: false, error };
}

function successResult(data: Record<string, unknown>): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

function errorResult(message: string): CallToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

function defineTool<Schema extends z.ZodObject>(spec: ToolSpec<Schema>): McpTool {
  return {
    descriptor: {
      name: spec.name,
      title: spec.title,
      description: spec.description,
      inputSchema: toInputSchema(spec.input),
      // Nothing here deletes or trashes anything.
      annotations: { title: spec.title, destructiveHint: false, ...spec.hints },
    },
    call: async (args, context) => {
      const parsed = spec.input.safeParse(args ?? {});
      if (!parsed.success) return errorResult(`Invalid arguments:\n${z.prettifyError(parsed.error)}`);
      const outcome = await spec.run(parsed.data, context);
      return outcome.ok ? successResult(outcome.data) : errorResult(outcome.error);
    },
  };
}

/** A video of the caller's organization, or null: another organization's video is "not found", never "forbidden". */
async function ownVideo(videoId: string, context: ToolContext) {
  return VideoService.getVideoIfOwner(videoId, context.principal.orgId);
}

const VideoId = z.string().regex(/^vid_/, "A video ID starts with vid_").describe("The video's ID (vid_…)");
const Timestamp = z.iso.datetime({ offset: true });

const searchVideos = defineTool({
  name: "search_videos",
  title: "Search videos",
  description:
    "Find moments in the organization's videos (trash excluded). Returns matches with the video, the second the match starts (`startSeconds`) and the matching transcript text. Titles, descriptions and transcripts are matched as text; with embeddings configured (`mode: hybrid`) transcript passages are also matched by meaning. Use get_watch_link to link to a moment.",
  input: z.object({
    query: z.string().trim().min(1).max(500).describe("What to look for: a phrase, a question or a topic"),
    limit: z.number().int().min(1).max(50).default(10).describe("Most matches to return"),
  }),
  hints: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  run: async ({ query, limit }, { principal }) => {
    const { mode, results } = await searchLibrary(principal.orgId, query, { limit });
    return ok({ mode, results });
  },
});

const listVideos = defineTool({
  name: "list_videos",
  title: "List videos",
  description:
    "List the organization's videos, newest first (trash excluded), with optional filters. Pass the previous result's `nextCursor` as `cursor` for the next page; it is null on the last page.",
  input: z.object({
    status: z.enum(videoStatusEnum.enumValues).optional().describe("Only videos in this processing state"),
    folderId: z
      .string()
      .regex(/^fld_/, "A folder ID starts with fld_")
      .optional()
      .describe("Only videos in this folder"),
    externalId: z.string().min(1).max(128).optional().describe("Only videos with this external ID (your own ID)"),
    createdAfter: Timestamp.optional().describe("Only videos created strictly after this time (ISO 8601)"),
    createdBefore: Timestamp.optional().describe("Only videos created strictly before this time (ISO 8601)"),
    limit: z.number().int().min(1).max(100).default(20).describe("Videos per page"),
    cursor: z.string().min(1).optional().describe("`nextCursor` from the previous page"),
  }),
  hints: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  run: async (input, { principal }) => {
    const cursor = input.cursor === undefined ? undefined : decodeListCursor(input.cursor);
    if (cursor === null) return refuse("Invalid cursor");
    const { videos, total, nextCursor } = await VideoService.listByOrg(principal.orgId, {
      page: 1,
      limit: input.limit,
      cursor,
      trashed: false,
      status: input.status,
      folderId: input.folderId,
      externalId: input.externalId,
      createdAfter: input.createdAfter === undefined ? undefined : new Date(input.createdAfter),
      createdBefore: input.createdBefore === undefined ? undefined : new Date(input.createdBefore),
    });
    return ok({ total, nextCursor, videos });
  },
});

const getVideo = defineTool({
  name: "get_video",
  title: "Get a video",
  description:
    "A video's details: title, description, status, visibility, duration, dates and its thumbnail and playback URLs.",
  input: z.object({ videoId: VideoId }),
  hints: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  run: async ({ videoId }, context) => {
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);
    const { assets, ...video } = found;
    return ok(await presentVideo(video, assets));
  },
});

const getTranscript = defineTool({
  name: "get_transcript",
  title: "Get a transcript",
  description:
    "A video's speech-to-text transcript with timed segments (seconds). Pass `from` and/or `to` to read only the segments spoken in that stretch.",
  input: z.object({
    videoId: VideoId,
    from: z.number().min(0).optional().describe("Start of the stretch, in seconds"),
    to: z.number().positive().optional().describe("End of the stretch, in seconds"),
  }),
  hints: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  run: async ({ videoId, from, to }, context) => {
    if (from !== undefined && to !== undefined && to <= from) return refuse("`to` must be after `from`");
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);
    const transcript = await videoTranscript(found.id);
    if (!transcript) return refuse("This video has no transcript yet");
    if (from === undefined && to === undefined) return ok({ videoId: found.id, ...transcript });
    const segments = segmentsInRange(transcript.segments, { from, to });
    const text = segments.map((segment) => segment.text.trim()).join(" ");
    return ok({ videoId: found.id, language: transcript.language, text, segments });
  },
});

const getInsights = defineTool({
  name: "get_insights",
  title: "Get AI insights",
  description:
    "What the AI pipeline produced for a video: a summary with key points, its topics and chapters (start seconds and title). `status` is `disabled` when the server has no AI configured, and `completed` once everything is ready.",
  input: z.object({ videoId: VideoId }),
  hints: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  run: async ({ videoId }, context) => {
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);
    const insights = await videoInsights(found.id);
    return ok({
      videoId: found.id,
      status: insights.status,
      language: insights.transcript?.language ?? null,
      summary: insights.summary
        ? { short: insights.summary.short, text: insights.summary.text, keyPoints: insights.summary.keyPoints }
        : null,
      topics: insights.summary?.topics ?? [],
      chapters: insights.chapters,
    });
  },
});

const getWatchLink = defineTool({
  name: "get_watch_link",
  title: "Get a watch link",
  description:
    "A link to the video's watch page that starts playing at `atSeconds`. A private video's link carries a playback token and stops working after 24 hours (`expiresAt`); a public video's link never expires. The video must be ready.",
  input: z.object({
    videoId: VideoId,
    atSeconds: z.number().min(0).default(0).describe("Second to start playing at"),
  }),
  hints: { readOnlyHint: true, idempotentHint: false, openWorldHint: false },
  run: async ({ videoId, atSeconds }, context) => {
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);
    if (found.deletedAt) return refuse("The video is in the trash");
    if (found.status !== "ready") return refuse(`The video is not ready to watch (status: ${found.status})`);
    if (found.duration !== null && Math.floor(atSeconds) > found.duration) {
      return refuse(`atSeconds is past the end of the video (${String(found.duration)} seconds long)`);
    }
    const token =
      found.playbackPolicy === "signed" ? await signPlaybackToken(found.playbackId, WATCH_LINK_TTL_SECONDS) : null;
    return ok({
      videoId: found.id,
      url: watchUrl(appUrl(), found.playbackId, { atSeconds, token: token?.token }),
      atSeconds: Math.floor(atSeconds),
      expiresAt: token ? token.expiresAt.toISOString() : null,
    });
  },
});

const createVideoFromUrl = defineTool({
  name: "create_video_from_url",
  title: "Create a video from a URL",
  description:
    "Add a video to the library by fetching a public http(s) URL of a video file. Returns the new video as a draft; it is queued for processing once fetched, then becomes ready (or failed). Check progress with get_video. The video starts private.",
  input: z.object({
    url: z.string().min(1).max(2048).describe("Public http(s) URL of the video file"),
    title: z.string().trim().min(1).max(200).optional().describe("Title; defaults to the file name in the URL"),
  }),
  hints: { readOnlyHint: false, idempotentHint: false, openWorldHint: true },
  run: async ({ url, title }, { principal }) => {
    const created = await VideoService.createDraft(principal.userId, principal.orgId, { input: { url }, title });
    if (!created.ok) return refuse(created.error.replace("input.url", "url"));
    await emitVideoEvent("video.created", created.video.id);
    await startIngest({ videoId: created.video.id, orgId: principal.orgId, url });
    return ok(created.video);
  },
});

const updateVideo = defineTool({
  name: "update_video",
  title: "Update a video",
  description:
    "Change a video's title, description or visibility. Making a video public lets anyone with its link watch it; private videos need a playback token. Returns the updated video.",
  input: z.object({
    videoId: VideoId,
    title: z.string().trim().min(1).max(200).optional().describe("New title"),
    description: z.string().max(5000).nullable().optional().describe("New description; null clears it"),
    visibility: z.enum(["private", "public"]).optional().describe("Who may watch: `public` or `private`"),
  }),
  hints: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  run: async ({ videoId, title, description, visibility }, context) => {
    if (title === undefined && description === undefined && visibility === undefined) {
      return refuse("Pass at least one of title, description or visibility");
    }
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);

    const patch: { title?: string; description?: string | null; visibility?: "private" | "public" } = {};
    if (title !== undefined) patch.title = title;
    if (description !== undefined) patch.description = description;
    if (visibility !== undefined) patch.visibility = visibility;
    const updated = await VideoService.updateMetadata(found.id, context.principal.orgId, patch);
    if (!updated.ok) return refuse(updated.error);
    await emitVideoEvent("video.updated", found.id);

    const current = await ownVideo(found.id, context);
    if (!current) return refuse(VIDEO_NOT_FOUND);
    const { assets, ...video } = current;
    return ok(await presentVideo(video, assets));
  },
});

const retryVideo = defineTool({
  name: "retry_video",
  title: "Retry a failed video",
  description:
    "Transcode a failed video again from the source file its upload kept, for a failure with a passing cause (a restart, a storage outage). Only a `failed` video whose source is still stored can be retried. Returns the video, now `queued`; check progress with get_video.",
  input: z.object({ videoId: VideoId }),
  hints: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  run: async ({ videoId }, context) => {
    const found = await ownVideo(videoId, context);
    if (!found) return refuse(VIDEO_NOT_FOUND);
    const { principal } = context;
    if (!canManage(principal.role) && (principal.userId === null || found.uploaderId !== principal.userId)) {
      return refuse("Only an owner or admin, or the member who uploaded it, can retry this video");
    }
    const retried = await VideoService.retry(found);
    if (!retried.ok) return refuse(retried.error);

    const current = await ownVideo(found.id, context);
    if (!current) return refuse(VIDEO_NOT_FOUND);
    const { assets, ...video } = current;
    return ok(await presentVideo(video, assets));
  },
});

/** Every tool the server offers. Nothing destructive: no trash, no delete. */
export const MCP_TOOLS: readonly McpTool[] = [
  searchVideos,
  listVideos,
  getVideo,
  getTranscript,
  getInsights,
  getWatchLink,
  createVideoFromUrl,
  updateVideo,
  retryVideo,
];

const TOOLS_BY_NAME = new Map(MCP_TOOLS.map((tool) => [tool.descriptor.name, tool]));

/**
 * Run a tool for the caller. Bad arguments and refusals are tool errors the
 * model can read; an unexpected failure is logged and reported generically,
 * so no internal detail reaches the client.
 */
export async function callTool(name: string, args: unknown, context: ToolContext): Promise<CallToolResult> {
  const tool = TOOLS_BY_NAME.get(name);
  if (!tool) throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${name}`);
  try {
    return await tool.call(args, context);
  } catch (error) {
    console.error(`[mcp] Tool ${name} failed`, error);
    return errorResult("The tool failed on the server. Try again later.");
  }
}
