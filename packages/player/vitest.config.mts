import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  // The logic outside the UI: metadata to tracks and chapters, URL building, the view beacon. The
  // custom elements wire that logic to Video.js and are checked on the test page (`pnpm dev`).
  coverageInclude: ["src/core/**/*.ts"],
  coverageFloor: { statements: 95, branches: 90, functions: 90, lines: 95 },
  // No integration tests yet: the project exists so `test:integration` runs (and passes) like everywhere else.
  integration: {},
});
