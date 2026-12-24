import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 86, branches: 82, functions: 83, lines: 87 },
  integration: {
    // Redis for the owner registry and the session-end signal; the tests start MediaMTX themselves.
    globalSetup: ["./src/test-services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
