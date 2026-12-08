import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 98, branches: 98, functions: 98, lines: 98 },
  // The client talks to a fake HTTP server, so its integration tests need no containers.
  integration: {},
});
