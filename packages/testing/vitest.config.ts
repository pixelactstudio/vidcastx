import { defineWorkspaceTestConfig } from "./src/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 54, branches: 40, functions: 51, lines: 56 },
  integration: {
    globalSetup: ["./src/global-setup.ts"],
    setupFiles: ["./src/file-setup.ts"],
  },
});
