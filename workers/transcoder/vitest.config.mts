import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 45, branches: 61, functions: 55, lines: 45 },
  integration: {
    globalSetup: ["./src/test-services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
