import { fileURLToPath } from "node:url";

import { defineWorkspaceTestConfig } from "@vidcastx/testing/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src", "test"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 89, branches: 81, functions: 92, lines: 92 },
  // tsconfig `paths`: `@server/*` is the API's own source.
  resolve: { alias: [{ find: /^@server\//, replacement: fileURLToPath(new URL("src/", import.meta.url)) }] },
  unit: { setupFiles: ["./test/setup/env.ts"] },
  integration: {
    globalSetup: ["./test/setup/services.ts"],
    setupFiles: ["./test/setup/env.ts", "@vidcastx/testing/file-setup"],
  },
});
