import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  // `src/index.ts` (the Better-Auth wiring) is exercised through the database by the API's integration tests
  // (apps/api/test/email, auth-providers); this package's own tests cover the email delivery and the env.
  coverageInclude: [
    "src/email/**/*.ts",
    "src/env.ts",
    "src/secret.ts",
    "src/security-notices.ts",
    "src/soft-delete.ts",
  ],
  coverageFloor: { statements: 96, branches: 93, functions: 98, lines: 96 },
  // Delivery is tested against an in-process SMTP server, so no containers are needed.
  integration: {},
});
