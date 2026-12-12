import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 100, branches: 100, functions: 100, lines: 100 },
  // Pure data and string checks: no containers.
  integration: {},
});
