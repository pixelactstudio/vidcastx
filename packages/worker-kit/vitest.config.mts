import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 95, branches: 90, functions: 95, lines: 95 },
  // The health server and ffprobe run for real; no containers (FFmpeg comes from the PATH, as in CI).
  integration: {},
});
