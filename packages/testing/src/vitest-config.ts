import type { ViteUserConfig } from "vitest/config";
import { configDefaults, defineConfig } from "vitest/config";

/** Coverage percentages a workspace must keep. Floors only ever go up. */
export interface CoverageFloor {
  statements: number;
  branches: number;
  functions: number;
  lines: number;
}

export interface WorkspaceTestOptions {
  /** Folders, relative to the workspace, that hold test files. */
  testDirectories: string[];
  /** Source files counted for coverage. */
  coverageInclude: string[];
  coverageFloor: CoverageFloor;
  unit?: {
    setupFiles?: string[];
    environment?: "node" | "jsdom";
  };
  /** Omit when the workspace has no integration tests. */
  integration?: {
    /** Usually a file whose default export calls `startTestServices`. */
    globalSetup?: string[];
    /** Usually ends with `@vidcastx/testing/file-setup`. */
    setupFiles?: string[];
  };
  resolve?: ViteUserConfig["resolve"];
  plugins?: ViteUserConfig["plugins"];
}

const TEST_EXTENSIONS = "{ts,tsx}";
const INTEGRATION_SUFFIX = `integration.test.${TEST_EXTENSIONS}`;

function filesIn(directories: string[], pattern: string): string[] {
  return directories.map((directory) => `${directory}/**/*.${pattern}`);
}

/**
 * The Vitest config every workspace with tests uses: a `unit` project
 * (`*.test.ts`, pure logic, Node only) and an `integration` project
 * (`*.integration.test.ts`, real services in Testcontainers), plus V8
 * coverage held to a floor.
 *
 * `vitest run --project unit` and `--project integration` run one level;
 * `vitest run` runs both; `vitest run --coverage` (CI) also enforces the floor.
 */
export function defineWorkspaceTestConfig(options: WorkspaceTestOptions): ViteUserConfig {
  const integrationFiles = filesIn(options.testDirectories, INTEGRATION_SUFFIX);
  const unit = {
    extends: true,
    test: {
      name: "unit",
      include: filesIn(options.testDirectories, `test.${TEST_EXTENSIONS}`),
      exclude: [...configDefaults.exclude, ...integrationFiles],
      environment: options.unit?.environment ?? "node",
      setupFiles: options.unit?.setupFiles ?? [],
    },
  };
  const integration = options.integration && {
    extends: true,
    test: {
      name: "integration",
      include: integrationFiles,
      environment: "node",
      // A fresh process per file: each file gets its own database, Redis database and module state.
      pool: "forks" as const,
      isolate: true,
      globalSetup: options.integration.globalSetup ?? [],
      setupFiles: options.integration.setupFiles ?? [],
      testTimeout: 30_000,
      hookTimeout: 120_000,
    },
  };
  return defineConfig({
    resolve: options.resolve,
    plugins: options.plugins,
    test: {
      passWithNoTests: true,
      projects: integration ? [unit, integration] : [unit],
      coverage: {
        provider: "v8",
        include: options.coverageInclude,
        exclude: [...(configDefaults.coverage.exclude ?? []), `**/*.test.${TEST_EXTENSIONS}`],
        reporter: ["text-summary", "json-summary"],
        reportsDirectory: "coverage",
        thresholds: { ...options.coverageFloor },
      },
    },
  });
}
