import { env } from "../env";
import { REFUSAL_CODES } from "./refusal";

/**
 * Optional subsystems an operator can turn off (MCP_ENABLED, URL_INGEST_ENABLED, WEBHOOKS_ENABLED).
 * Off, their routes answer 404 as if they did not exist. Mutable so tests can flip them.
 * Each defaults to on, also when env validation is skipped (the OpenAPI export).
 */
export const features = {
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
  mcp: env.MCP_ENABLED ?? true,
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
  urlIngest: env.URL_INGEST_ENABLED ?? true,
  // oxlint-disable-next-line typescript/no-unnecessary-condition -- undefined when env validation is skipped
  webhooks: env.WEBHOOKS_ENABLED ?? true,
};

/** The answer of a route whose subsystem is turned off. */
export const FEATURE_OFF = { error: "Not found", code: REFUSAL_CODES.featureOff } as const;
