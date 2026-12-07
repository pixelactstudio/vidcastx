import { env } from "../env";

/**
 * Runtime webhook settings. Mutable so tests can flip the SSRF guard for
 * a local receiver; production reads it once from the environment.
 */
export const webhookSettings = {
  allowPrivateUrls: env.WEBHOOKS_ALLOW_PRIVATE_URLS,
};
