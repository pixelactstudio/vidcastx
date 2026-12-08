import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  // The schema files are declarations and `client.ts` is a connection; both are exercised by every
  // other workspace's integration tests. This package's own tests cover the migrations and their runner.
  coverageInclude: ["src/migrate.ts"],
  coverageFloor: { statements: 98, branches: 98, functions: 98, lines: 98 },
  integration: {
    globalSetup: ["./test/setup/services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
