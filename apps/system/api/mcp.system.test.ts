/**
 * The MCP server at /mcp on the production image, spoken to as an MCP client does: JSON-RPC
 * messages POSTed over Streamable HTTP with an API key. The video goes through the real pipeline
 * and the fake AI providers (src/fakes), so its transcript and search hits are known in advance.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { Tenant } from "../src/lib/api-client.ts";
import { urls } from "../src/config.ts";
import { newTenant } from "../src/lib/api-client.ts";
import { waitFor } from "../src/lib/http.ts";

const PROTOCOL_VERSION = "2025-06-18";

const ToolResultSchema = z.object({
  isError: z.boolean().optional(),
  content: z.array(z.object({ type: z.string(), text: z.string().optional() })),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
});

let tenant: Tenant;
let videoId = "";
let playbackId = "";
let nextId = 1;

function post(headers: Record<string, string>, message: unknown): Promise<Response> {
  return fetch(`${urls.api}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL_VERSION,
      ...headers,
    },
    body: JSON.stringify(message),
  });
}

/** One JSON-RPC request with the tenant's API key; returns its `result`. */
async function rpc(method: string, params: unknown): Promise<unknown> {
  const id = nextId++;
  const response = await post({ authorization: `Bearer ${tenant.api.apiKey}` }, { jsonrpc: "2.0", id, method, params });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method}: HTTP ${String(response.status)} ${text}`);
  const body = z.object({ id: z.number(), result: z.unknown() }).parse(JSON.parse(text));
  expect(body.id).toBe(id);
  return body.result;
}

async function callTool(name: string, args: Record<string, unknown>) {
  return ToolResultSchema.parse(await rpc("tools/call", { name, arguments: args }));
}

beforeAll(async () => {
  tenant = await newTenant("mcp");
  const video = await tenant.api.uploadReadyVideo({ title: "MCP zoo tour", visibility: "private" });
  videoId = video.id;
  playbackId = video.playbackId;
});

describe("MCP server", () => {
  it("refuses a client without an API key", async () => {
    const response = await post(
      {},
      {
        jsonrpc: "2.0",
        id: 0,
        method: "initialize",
        params: { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "system", version: "1" } },
      },
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  });

  it("initializes and lists its tools", async () => {
    const initialized = z.object({ protocolVersion: z.string(), serverInfo: z.object({ name: z.string() }) }).parse(
      await rpc("initialize", {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: {},
        clientInfo: { name: "system", version: "1" },
      }),
    );
    expect(initialized.serverInfo.name).toBe("vidcastx");

    const { tools } = z.object({ tools: z.array(z.object({ name: z.string() })) }).parse(await rpc("tools/list", {}));
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining(["search_videos", "get_transcript", "get_watch_link", "update_video"]),
    );
  });

  it("reads the transcript once the AI run has produced it", async () => {
    const transcript = await waitFor("the transcript", 120_000, async () => {
      const result = await callTool("get_transcript", { videoId });
      return result.isError ? null : result.structuredContent;
    });
    expect(z.string().parse(transcript?.text)).toContain("orange penguins");
  });

  it("finds the moment a phrase is spoken", async () => {
    const hits = await waitFor("the passage to be searchable", 60_000, async () => {
      const result = await callTool("search_videos", { query: "orange penguins" });
      const found = z
        .object({ results: z.array(z.object({ videoId: z.string(), startSeconds: z.number() })) })
        .parse(result.structuredContent);
      // The text match (at 3 s) answers as soon as the transcript is saved, before its passage (from 0 s) is embedded.
      return found.results.some((hit) => hit.startSeconds === 0) ? found.results : null;
    });
    expect(hits[0]).toEqual(expect.objectContaining({ videoId, startSeconds: 0 }));
  });

  it("links to a private video with a token that lets the player in", async () => {
    const result = await callTool("get_watch_link", { videoId, atSeconds: 3 });
    expect(result.isError ?? false).toBe(false);
    const url = new URL(z.object({ url: z.string() }).parse(result.structuredContent).url);

    expect(`${url.origin}${url.pathname}`).toBe(`${urls.app}/v/${playbackId}`);
    expect(url.searchParams.get("t")).toBe("3");
    const token = url.searchParams.get("token") ?? "";
    expect((await fetch(`${urls.api}/api/v1/playback/${playbackId}`)).status).toBe(401);
    expect((await fetch(`${urls.api}/api/v1/playback/${playbackId}?token=${encodeURIComponent(token)}`)).status).toBe(
      200,
    );
    expect((await fetch(url)).status).toBe(200);
  });

  it("updates the video's title", async () => {
    const result = await callTool("update_video", { videoId, title: "Renamed by an agent" });
    expect(result.isError ?? false).toBe(false);
    expect((await tenant.api.getVideo(videoId)).title).toBe("Renamed by an agent");
  });

  it("does not reach another organization's video", async () => {
    const other = await newTenant("mcpother");
    const theirs = await other.api.createVideo({ title: "Not yours" });
    const result = await callTool("get_video", { videoId: theirs.id });
    expect(result.isError).toBe(true);
    expect(result.content[0]?.text).toBe("Video not found");
  });
});
