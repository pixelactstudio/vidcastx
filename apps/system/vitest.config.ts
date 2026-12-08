import { defineConfig } from "vitest/config";

/**
 * The HTTP suites. `src/run.ts` starts the stacks; run them through it (`pnpm test:system:api`,
 * `pnpm test:system:selfhost`), not with `vitest` directly.
 *
 * - api: the public REST API, webhooks and playback URLs against the running system stack.
 *   Files run in parallel, each with its own organization.
 * - selfhost: starts and upgrades its own stacks, one file at a time (they share host ports).
 */
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "api",
          include: ["api/**/*.system.test.ts"],
          testTimeout: 5 * 60_000,
          hookTimeout: 5 * 60_000,
        },
      },
      {
        test: {
          name: "selfhost",
          include: ["selfhost/**/*.system.test.ts"],
          fileParallelism: false,
          testTimeout: 10 * 60_000,
          hookTimeout: 30 * 60_000,
        },
      },
    ],
  },
});
