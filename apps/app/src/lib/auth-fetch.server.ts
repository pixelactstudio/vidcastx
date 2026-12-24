import type { z } from "zod";
import { getRequestHeader } from "@tanstack/react-start/server";

import { env } from "#app/env";

/** The caller's cookie and authorization header, for a server-side call made on their behalf. */
export function forwardedHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const cookie = getRequestHeader("cookie");
  const authorization = getRequestHeader("authorization");
  if (cookie) headers.cookie = cookie;
  if (authorization) headers.authorization = authorization;
  return headers;
}

/**
 * Server-side GET against the Better-Auth endpoints of the API, with the
 * caller's cookie forwarded. Resolves to `null` when the caller is not signed
 * in or the body is empty; throws when the API is unreachable or answers with
 * an unexpected status or shape.
 */
export async function authApiGet<T>(path: string, schema: z.ZodType<T>): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(`${env.API_URL}${path}`, { method: "GET", headers: forwardedHeaders() });
  } catch (error) {
    console.error(`auth api unreachable: GET ${path}`, error);
    throw new Error("Cannot reach the Vidcastx API", { cause: error });
  }

  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) {
    console.error(`auth api failed: GET ${path} answered ${String(response.status)}`);
    throw new Error(`The Vidcastx API answered ${String(response.status)}`);
  }

  const body: unknown = await response.json();
  if (body === null) return null;

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    console.error(`auth api returned an unexpected shape: GET ${path}`, parsed.error);
    throw new Error("The Vidcastx API returned an unexpected response");
  }
  return parsed.data;
}
