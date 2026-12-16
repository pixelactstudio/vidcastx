import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 89, branches: 79, functions: 88, lines: 90 },
  integration: {
    globalSetup: ["./src/test-services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
