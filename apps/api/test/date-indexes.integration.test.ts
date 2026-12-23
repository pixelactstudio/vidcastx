import { describe, expect, it } from "vitest";

import { sql } from "@vidcastx/database";
import { db } from "@vidcastx/database/client";

describe("indexes on dates", () => {
  it("sort nulls the way ORDER BY ... DESC does, or Postgres cannot read a list's order from them", async () => {
    const { rows } = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexdef LIKE '%DESC NULLS LAST%'`,
    );
    expect(rows).toEqual([]);
  });

  it("give the library its order without a sort", async () => {
    const plan = await db.transaction(async (tx) => {
      // An empty table is cheapest to scan and sort: leave only the index to choose.
      await tx.execute(sql`SET LOCAL enable_seqscan = off`);
      await tx.execute(sql`SET LOCAL enable_bitmapscan = off`);
      const { rows } = await tx.execute<{ "QUERY PLAN": string }>(
        sql`EXPLAIN SELECT id FROM "video" WHERE org_id = 'org_1' ORDER BY created_at DESC, id DESC LIMIT 10`,
      );
      return rows.map((row) => row["QUERY PLAN"]).join("\n");
    });
    expect(plan).toContain("video_orgId_createdAt_id_idx");
    expect(plan).not.toContain("Sort");
  });
});
