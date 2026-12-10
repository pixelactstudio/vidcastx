import { describe, expect, it, vi } from "vitest";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";

const pool = db.$client;

describe("Postgres pool (OPS-06)", () => {
  it("listens for errors on idle connections", () => {
    expect(pool.listenerCount("error")).toBeGreaterThan(0);
  });

  it("keeps working after Postgres drops an idle connection", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    // Two connections at once, so the one that is killed is not the one doing the killing.
    const [victim, killer] = await Promise.all([pool.connect(), pool.connect()]);
    const { rows } = await victim.query<{ pid: number }>("select pg_backend_pid() as pid");
    victim.release();
    await killer.query("select pg_terminate_backend($1)", [rows[0]?.pid]);
    killer.release();

    await vi.waitFor(() => {
      expect(errors).toHaveBeenCalled();
    });
    const result = await db.execute<{ one: number }>(sql`select 1 as one`);
    expect(result.rows[0]?.one).toBe(1);
    errors.mockRestore();
  });

  it("sets a statement and an idle-in-transaction timeout on every connection", async () => {
    const statement = await db.execute<{ statement_timeout: string }>(sql`show statement_timeout`);
    const idle = await db.execute<{ idle_in_transaction_session_timeout: string }>(
      sql`show idle_in_transaction_session_timeout`,
    );

    expect(statement.rows[0]?.statement_timeout).not.toBe("0");
    expect(idle.rows[0]?.idle_in_transaction_session_timeout).not.toBe("0");
  });
});
