import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 80, branches: 70, functions: 80, lines: 80 },
  integration: {
    // Redis for the owner registry and the session-end signal; the tests start MediaMTX themselves.
    globalSetup: ["./src/test-services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
