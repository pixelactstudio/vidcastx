import { env } from "../env";

/**
 * Runtime settings for fetching source URLs. Mutable so tests can shrink the
 * limits and flip the SSRF guard for a local file server; production reads
 * them once from the environment.
 */
export const ingestSettings = {
  allowPrivateUrls: env.INGEST_ALLOW_PRIVATE_URLS,
  maxBytes: env.INGEST_MAX_BYTES,
  connectTimeoutMs: env.INGEST_CONNECT_TIMEOUT_SECONDS * 1000,
  totalTimeoutMs: env.INGEST_TIMEOUT_SECONDS * 1000,
};
