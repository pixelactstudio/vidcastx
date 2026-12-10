/**
 * Test environment for every API test file, unit and integration. Runs before
 * the file imports anything that validates its environment (`env.ts`).
 * Integration files then point the connection variables at their own
 * containers (`@vidcastx/testing/file-setup`, listed after this file).
 */
import { applyTestEnv } from "@vidcastx/testing/test-env";

applyTestEnv({
  // Placeholders so `env.ts` validates in unit tests, which never connect.
  defaults: {
    DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/vidcastx_test",
    REDIS_HOST: "127.0.0.1",
    REDIS_PORT: "6379",
    S3_ENDPOINT: "http://127.0.0.1:9000",
    S3_REGION: "us-east-1",
    S3_ACCESS_KEY_ID: "test",
    S3_SECRET_ACCESS_KEY: "test-secret",
    S3_BUCKET_NAME: "vidcastx-test",
  },
  overrides: {
    NODE_ENV: "test",
    JWT_SECRET: "test-jwt-secret-for-testing-only-32chars!",
    TRANSCODER_SECRET: "test-transcoder-secret-at-least-32-characters",
    BETTER_AUTH_SECRET: "test-better-auth-secret-at-least-32-characters",
    BETTER_AUTH_URL: "http://localhost:4001",
    TRUSTED_ORIGINS: "http://localhost:4000",
    API_PUBLIC_URL: "http://localhost:4001",
    // Watch links fall back to the first trusted origin.
    APP_URL: "",
    PLAYBACK_SIGNING_SECRET: "test-playback-signing-secret-at-least-32-chars",
    // The secret a rotation replaced: tokens it signed still verify (API-09).
    PLAYBACK_SIGNING_SECRET_PREVIOUS: "test-previous-playback-secret-at-least-32-chars",
    GITHUB_CLIENT_ID: "test-github-client-id",
    GITHUB_CLIENT_SECRET: "test-github-client-secret",
    DISCORD_CLIENT_ID: "test-discord-client-id",
    DISCORD_CLIENT_SECRET: "test-discord-client-secret",
    // Tests exercise the SSRF guard; suites that need a local receiver opt in per test (`webhookSettings`).
    WEBHOOKS_ALLOW_PRIVATE_URLS: "false",
    // Same for simulcast servers (`liveSettings.simulcastAllowPrivateUrls`).
    SIMULCAST_ALLOW_PRIVATE_URLS: "false",
    // A fixed test key, so simulcast targets can be stored (`liveSettings.simulcastEncryptionKey`).
    SIMULCAST_ENCRYPTION_KEY: "000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f",
    // Same for source URLs (`ingestSettings`).
    INGEST_ALLOW_PRIVATE_URLS: "false",
    // A small upload limit (1 MiB), so tests can upload past it without real bytes.
    UPLOAD_MAX_BYTES: "1048576",
    // AI is off unless a suite points it at fake providers (`setAiConfig`), so real keys are never called.
    AI_STT_BASE_URL: "",
    AI_STT_API_KEY: "",
    ANTHROPIC_API_KEY: "",
    ANTHROPIC_BASE_URL: "",
    AI_LLM_PROVIDER: "",
    AI_LLM_BASE_URL: "",
    AI_LLM_API_KEY: "",
    AI_EMBEDDINGS_BASE_URL: "",
    AI_EMBEDDINGS_API_KEY: "",
    AI_CAPTION_LANGUAGES: "",
    // The instance administrator the admin suites sign in as (DATA-20).
    INSTANCE_ADMIN_EMAILS: "operator@test.vidcastx.dev",
    // No real mail from tests; verification stays off (the default without SMTP).
    SMTP_HOST: "",
    EMAIL_VERIFICATION_REQUIRED: "",
  },
});
