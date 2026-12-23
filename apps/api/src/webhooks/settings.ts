import { env } from "../env";

/**
 * Runtime webhook settings. Mutable so tests can flip the SSRF guard for
 * a local receiver or lower a limit; production reads them once from the
 * environment.
 */
export const webhookSettings = {
  allowPrivateUrls: env.WEBHOOKS_ALLOW_PRIVATE_URLS,
  /** Endpoints one organization may have (`WEBHOOK_MAX_ENDPOINTS_PER_ORG`). */
  maxEndpointsPerOrg: env.WEBHOOK_MAX_ENDPOINTS_PER_ORG,
  /** Deliveries to one endpoint in flight at once, across API processes (`WEBHOOK_ENDPOINT_CONCURRENCY`). */
  endpointConcurrency: env.WEBHOOK_ENDPOINT_CONCURRENCY,
  /** Days of failing deliveries before an endpoint is turned off; 0 never (`WEBHOOK_AUTO_DISABLE_DAYS`). */
  autoDisableDays: env.WEBHOOK_AUTO_DISABLE_DAYS,
  /** Days a settled delivery stays in the log; 0 forever (`RETENTION_WEBHOOK_DELIVERY_DAYS`). */
  deliveryLogDays: env.RETENTION_WEBHOOK_DELIVERY_DAYS,
  /** Hex key that encrypts signing secrets at rest, or undefined (`DATA_ENCRYPTION_KEY`). */
  encryptionKey: env.DATA_ENCRYPTION_KEY,
};
