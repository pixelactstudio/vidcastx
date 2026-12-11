// A relative import, not @vidcastx/testing: that package depends on @vidcastx/database, which depends on this one,
// and a workspace dependency here would close the cycle.
import { defineWorkspaceTestConfig } from "../testing/src/vitest-config";

export default defineWorkspaceTestConfig({
  testDirectories: ["src"],
  coverageInclude: ["src/**/*.ts"],
  coverageFloor: { statements: 95, branches: 90, functions: 100, lines: 95 },
  // Pure file reads in a temporary folder: no containers.
  integration: {},
});
