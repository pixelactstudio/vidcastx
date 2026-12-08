import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 55, branches: 10, functions: 52, lines: 62 },
  integration: {
    globalSetup: ["./test/setup/services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
