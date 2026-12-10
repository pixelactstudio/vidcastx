/**
 * Opt-in container reuse across runs for faster local loops
 * (`TESTCONTAINERS_REUSE_ENABLE=true`). Never in CI, where every run starts clean.
 */
export function isContainerReuseEnabled(): boolean {
  return process.env.TESTCONTAINERS_REUSE_ENABLE === "true" && !process.env.CI;
}
