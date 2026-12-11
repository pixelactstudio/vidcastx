import type { PrincipalResult } from "@server/auth/principal";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { resolvePrincipal } from "@server/auth/principal";
import { env } from "@server/env";
import { FEATURE_OFF, features } from "@server/lib/features";
import { requestClientIp } from "@server/modules/internal/client-ip";
import { Elysia } from "elysia";

import { mcpRateLimiter } from "./rate-limit";
import { createMcpServer } from "./server";

/** JSON-RPC "server error": the request never reached the MCP layer. */
const SERVER_ERROR = -32_000;

type Refusal = Extract<PrincipalResult, { ok: false }>["reason"];

const REFUSALS: Record<Refusal, { status: 400 | 401 | 403; message: string }> = {
  unauthenticated: {
    status: 401,
    message: "Unauthorized: send an API key as `Authorization: Bearer vcx_live_…`",
  },
  no_active_org: { status: 400, message: "No active organization. Please select an organization first." },
  not_a_member: { status: 403, message: "You are not a member of this organization" },
  org_deleted: { status: 403, message: "This organization has been deleted" },
  org_suspended: { status: 403, message: "This organization is suspended" },
  two_factor_required: { status: 403, message: "This organization requires two-factor authentication" },
};

function jsonRpcError(status: number, message: string, headers?: Record<string, string>): Response {
  return Response.json({ jsonrpc: "2.0", error: { code: SERVER_ERROR, message }, id: null }, { status, headers });
}

function refusal(reason: Refusal): Response {
  const { status, message } = REFUSALS[reason];
  return jsonRpcError(status, message, status === 401 ? { "www-authenticate": 'Bearer realm="Vidcastx"' } : undefined);
}

/**
 * Browsers send `Origin`; MCP clients outside a browser do not. A browser
 * page may only call with a session when it is one of our own origins
 * (DNS-rebinding protection, required by the MCP transport spec).
 */
function isAllowedOrigin(origin: string | null): boolean {
  return origin === null || env.TRUSTED_ORIGINS.includes(origin);
}

/**
 * One MCP request (Streamable HTTP, stateless, JSON responses): check the
 * origin, rate-limit, resolve the caller exactly as `/v1` does, then answer
 * with a server bound to that caller.
 */
export async function serveMcp(request: Request, clientIp: string): Promise<Response> {
  if (!isAllowedOrigin(request.headers.get("origin"))) return jsonRpcError(403, "Origin not allowed");
  if (!(await mcpRateLimiter.isAllowed(clientIp))) {
    return jsonRpcError(429, "Too many requests. Try again later.", { "retry-after": "60" });
  }

  const result = await resolvePrincipal(request.headers);
  if (!result.ok) return refusal(result.reason);
  // The tools read the whole library; someone limited to some folders uses the dashboard instead (MKT-16).
  if (result.principal.folderIds !== null) {
    return jsonRpcError(403, "MCP is not available to people limited to some folders");
  }

  const server = createMcpServer(result.principal);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}

/** Stateless server: no standalone SSE stream (GET) and no session to end (DELETE). */
function methodNotAllowed(): Response {
  return jsonRpcError(405, "Method not allowed: send MCP messages with POST", { allow: "POST" });
}

/**
 * `/mcp`: the MCP server (Streamable HTTP), authenticated like `/v1` with an
 * API key or a session. Hidden from the OpenAPI document: it speaks JSON-RPC,
 * documented on its own docs page.
 */
export const mcpController = new Elysia({ name: "mcp-controller" })
  // MCP_ENABLED=false: /mcp answers 404 as if it did not exist.
  .onBeforeHandle(function requireMcpEnabled({ status }) {
    return features.mcp ? undefined : status(404, FEATURE_OFF);
  })
  .post(
    "/mcp",
    async function handleMcpRequest({ request, server }) {
      const clientIp = requestClientIp({ request, server });
      return serveMcp(request, clientIp);
    },
    // The transport reads the body itself, so Elysia must leave it unread.
    { parse: "none", detail: { hide: true } },
  )
  .get("/mcp", methodNotAllowed, { detail: { hide: true } })
  .delete("/mcp", methodNotAllowed, { detail: { hide: true } });
