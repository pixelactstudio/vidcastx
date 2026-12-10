import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 95, branches: 90, functions: 100, lines: 95 },
  // Pure file reads in a temporary folder: no containers.
  integration: {},
});
