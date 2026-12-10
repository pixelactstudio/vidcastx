import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["scripts", "src"],
  coverageInclude: ["scripts/**/*.ts"],
  coverageFloor: { statements: 86, branches: 79, functions: 91, lines: 88 },
  // The integration tests read the committed docs from disk; they need no services.
  integration: {},
});
