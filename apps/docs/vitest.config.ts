import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["scripts", "src"],
  coverageInclude: ["scripts/**/*.ts"],
  coverageFloor: { statements: 85, branches: 81, functions: 91, lines: 87 },
  // The integration tests read the committed docs from disk; they need no services.
  integration: {},
});
