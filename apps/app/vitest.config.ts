import tsconfigPaths from "vite-tsconfig-paths";

import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.{ts,tsx}"],
  coverageFloor: { statements: 49, branches: 48, functions: 52, lines: 49 },
  // Component tests render in jsdom (each file opts in with `@vitest-environment jsdom`); they need no containers.
  integration: { setupFiles: ["./src/test/setup.ts"] },
  plugins: [tsconfigPaths({ projects: ["./tsconfig.json"] })],
});
