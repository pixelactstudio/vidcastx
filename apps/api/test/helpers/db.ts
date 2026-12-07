import { db } from "@vidcastx/database/client";
import { truncateAllTables } from "@vidcastx/database/testing";

/** Wipe every table in the test database. Call from `beforeEach`. */
export async function resetDatabase(): Promise<void> {
  await truncateAllTables(db.$client);
}
