import { describe, expect, it, vi } from "vitest";

import { logIdleClientErrors, poolConfig } from "@vidcastx/database/pool";

const settings = {
  DATABASE_URL: "postgresql://u:p@db:5432/vidcastx",
  DATABASE_POOL_MAX: 15,
  DATABASE_STATEMENT_TIMEOUT_MS: 30_000,
  DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: 45_000,
};

describe("poolConfig (OPS-06, DATA-15)", () => {
  it("bounds the pool and sets both timeouts on every connection", () => {
    expect(poolConfig(settings)).toMatchObject({
      max: 15,
      statement_timeout: 30_000,
      idle_in_transaction_session_timeout: 45_000,
    });
  });

  it("leaves a limit off when it is 0", () => {
    const config = poolConfig({
      ...settings,
      DATABASE_STATEMENT_TIMEOUT_MS: 0,
      DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS: 0,
    });

    expect(config.statement_timeout).toBeUndefined();
    expect(config.idle_in_transaction_session_timeout).toBeUndefined();
  });
});

describe("logIdleClientErrors (OPS-06)", () => {
  it("logs an idle client's error instead of letting it crash the process", () => {
    const listeners: ((error: Error) => void)[] = [];
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logIdleClientErrors({ on: (_event, listener) => listeners.push(listener) });

    listeners[0]?.(new Error("terminating connection due to administrator command"));

    expect(errors).toHaveBeenCalledWith(expect.stringContaining("[db]"), expect.any(Error));
    errors.mockRestore();
  });
});
