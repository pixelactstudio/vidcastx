import tsconfigPaths from "vite-tsconfig-paths";

import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.{ts,tsx}"],
  coverageFloor: { statements: 15, branches: 23, functions: 12, lines: 14 },
  plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] })],
});
