import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 88, branches: 66, functions: 98, lines: 93 },
  integration: {
    globalSetup: ["./test/setup/services.ts"],
    setupFiles: ["@vidcastx/testing/file-setup"],
  },
});
