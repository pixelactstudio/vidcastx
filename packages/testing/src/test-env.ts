export interface TestEnvChanges {
  /** Set only where the variable is unset or empty. */
  defaults?: Readonly<Record<string, string>>;
  /** Always set, whatever the shell says. */
  overrides?: Readonly<Record<string, string>>;
}

/**
 * Seed `process.env` for a test run. Call it from a Vitest setup file, before
 * any module that validates its environment (`env.ts`) is imported.
 */
export function applyTestEnv({ defaults = {}, overrides = {} }: TestEnvChanges = {}): void {
  for (const [key, value] of Object.entries(defaults)) {
    if (!process.env[key]) process.env[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) process.env[key] = value;
}
