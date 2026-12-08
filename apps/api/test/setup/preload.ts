/* oxlint-disable no-restricted-properties -- test env bootstrap: must seed process.env before any env.ts is evaluated */
/**
 * Runs once before any test file (see bunfig.toml). Points the API at an
 * isolated `<db>_test` database, fills in local-infra defaults for anything
 * the developer's `.env` does not set, and migrates the test database.
 *
 * This is the env bootstrap for tests, so it writes `process.env` directly
 * before any `env.ts` is evaluated.
 */
import { prepareTestDatabase, toTestDatabaseUrl } from "@vidcastx/database/testing";

// Defaults match docker-compose.yml + .env.example so a clean checkout works.
const DEFAULTS: Record<string, string> = {
  DATABASE_URL: "postgresql://admin:password@localhost:5432/vidcastx",
  REDIS_HOST: "localhost",
  REDIS_PORT: "6380",
  S3_ENDPOINT: "http://localhost:9000",
  S3_REGION: "us-east-1",
  S3_ACCESS_KEY_ID: "admin",
  S3_SECRET_ACCESS_KEY: "password",
  S3_BUCKET_NAME: "vidcastx-bucket",
  JWT_SECRET: "test-jwt-secret-for-testing-only-32chars!",
  TRANSCODER_SECRET: "test-transcoder-secret",
  BETTER_AUTH_SECRET: "test-better-auth-secret-at-least-32-characters",
  BETTER_AUTH_URL: "http://localhost:4001",
  TRUSTED_ORIGINS: "http://localhost:4000",
  API_PUBLIC_URL: "http://localhost:4001",
  PLAYBACK_SIGNING_SECRET: "test-playback-signing-secret-at-least-32-chars",
  GITHUB_CLIENT_ID: "test-github-client-id",
  GITHUB_CLIENT_SECRET: "test-github-client-secret",
  DISCORD_CLIENT_ID: "test-discord-client-id",
  DISCORD_CLIENT_SECRET: "test-discord-client-secret",
};

for (const [key, value] of Object.entries(DEFAULTS)) {
  if (!process.env[key]) process.env[key] = value;
}

process.env.NODE_ENV = "test";
// Forced whatever `.env` says. Tests exercise the SSRF guard; suites that
// need a local receiver opt in per test through `webhookSettings`.
// AI is off unless a suite points it at fake providers (`setAiConfig`), so a
// developer's real keys are never called from tests.
const FORCED: Record<string, string> = {
  WEBHOOKS_ALLOW_PRIVATE_URLS: "false",
  AI_STT_BASE_URL: "",
  AI_STT_API_KEY: "",
  ANTHROPIC_API_KEY: "",
  AI_EMBEDDINGS_BASE_URL: "",
  AI_EMBEDDINGS_API_KEY: "",
  // No real mail from tests; verification stays off (the default without SMTP).
  SMTP_HOST: "",
  EMAIL_VERIFICATION_REQUIRED: "",
};
for (const [key, value] of Object.entries(FORCED)) process.env[key] = value;
process.env.DATABASE_URL = toTestDatabaseUrl(process.env.DATABASE_URL ?? DEFAULTS.DATABASE_URL ?? "");

await prepareTestDatabase(process.env.DATABASE_URL);
