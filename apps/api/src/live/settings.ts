import { env } from "../env";

/**
 * Runtime live-streaming settings. Mutable so tests can turn live on and
 * lower the limit; production reads them once from the environment.
 */
export const liveSettings = {
  /** With live off, every `/v1/live-streams` route answers 404. */
  enabled: env.LIVE_ENABLED,
  maxStreamsPerOrg: env.LIVE_MAX_STREAMS_PER_ORG,
};
