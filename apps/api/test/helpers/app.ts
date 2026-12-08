import { treaty } from "@elysiajs/eden";
import { app } from "@server/app";
import { setObjectStorage } from "@server/lib/object-storage";
import { beforeEach } from "vitest";

import { resetDatabase } from "@vidcastx/testing/fixtures";

import { FakeObjectStorage } from "./fake-storage";

/** Eden treaty client bound to the in-process app (no network). */
export const api = treaty(app).api;

/**
 * Standard per-file setup: truncate the test DB and install a fresh fake
 * storage before each test. Returns a getter for the current fake.
 */
export function useTestApp(): { storage: () => FakeObjectStorage } {
  let storage = new FakeObjectStorage();
  beforeEach(async () => {
    await resetDatabase();
    storage = new FakeObjectStorage();
    setObjectStorage(storage);
  });
  return { storage: () => storage };
}
