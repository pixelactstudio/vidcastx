import type { Principal } from "@server/auth/principal";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

import { callTool, MCP_TOOLS } from "./tools";

export const MCP_SERVER_INFO = { name: "vidcastx", title: "VidcastX", version: "1.0.0" } as const;

const INSTRUCTIONS =
  "VidcastX is a video library. Use search_videos to find moments by what is said in them, " +
  "get_transcript and get_insights to read a video, and get_watch_link to link to an exact moment. " +
  "Every tool acts on the organization of the API key (or signed-in session) that connected.";

/**
 * An MCP server bound to one caller. The HTTP route builds one per request
 * (stateless Streamable HTTP), so a tool can only ever see the organization
 * and rights of the credentials on that request.
 */
export function createMcpServer(principal: Principal): Server {
  const server = new Server({ ...MCP_SERVER_INFO }, { capabilities: { tools: {} }, instructions: INSTRUCTIONS });
  server.setRequestHandler(ListToolsRequestSchema, () => ({ tools: MCP_TOOLS.map((tool) => tool.descriptor) }));
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    callTool(request.params.name, request.params.arguments, { principal }),
  );
  return server;
}
