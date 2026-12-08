import { describe, expect, it } from "vitest";

import { defineWorkspaceTestConfig } from "./vitest-config";

const floor = { statements: 50, branches: 40, functions: 30, lines: 50 };

describe("defineWorkspaceTestConfig", () => {
  it("splits unit and integration files into two projects", () => {
    const config = defineWorkspaceTestConfig({
      testDirectories: ["src", "test"],
      coverageInclude: ["src/**/*.ts"],
      coverageFloor: floor,
      integration: { globalSetup: ["./global.ts"], setupFiles: ["./file.ts"] },
    });

    expect(config.test?.projects).toMatchObject([
      {
        test: {
          name: "unit",
          include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["src/**/*.integration.test.{ts,tsx}", "test/**/*.integration.test.{ts,tsx}"],
          globalSetup: ["./global.ts"],
          setupFiles: ["./file.ts"],
        },
      },
    ]);
    expect(JSON.stringify(config.test?.projects?.[0])).toContain('"exclude":');
    expect(JSON.stringify(config.test?.projects?.[0])).toContain("src/**/*.integration.test.{ts,tsx}");
    expect(config.test?.coverage).toMatchObject({ provider: "v8", thresholds: floor });
  });

  it("has only a unit project when there are no integration tests", () => {
    const config = defineWorkspaceTestConfig({ testDirectories: ["src"], coverageInclude: [], coverageFloor: floor });

    expect(config.test?.projects).toHaveLength(1);
  });
});
