import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 93, branches: 78, functions: 100, lines: 97 },
  // The health server and ffprobe run for real; no containers (FFmpeg comes from the PATH, as in CI).
  integration: {},
});
