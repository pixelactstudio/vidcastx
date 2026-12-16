import { claimOrgSlot, ingestSettings, releaseOrgSlot } from "@server/ingest/org-slots";
import { afterEach, describe, expect, it } from "vitest";

import { useTestApp } from "./helpers/app";

useTestApp();

const defaults = { ...ingestSettings };

afterEach(() => {
  Object.assign(ingestSettings, defaults);
});

// API-27: one organization's bulk import cannot hold every fetch slot.
describe("per-organization ingest slots", () => {
  it("lets an organization run only its share at once, and frees a slot when a fetch ends", async () => {
    ingestSettings.maxPerOrg = 2;

    expect(await claimOrgSlot("org_busy", "job_1")).toBe(true);
    expect(await claimOrgSlot("org_busy", "job_2")).toBe(true);
    expect(await claimOrgSlot("org_busy", "job_3")).toBe(false);
    // Another organization is not held up.
    expect(await claimOrgSlot("org_quiet", "job_4")).toBe(true);

    await releaseOrgSlot("org_busy", "job_1");
    expect(await claimOrgSlot("org_busy", "job_3")).toBe(true);
    expect(await claimOrgSlot("org_busy", "job_5")).toBe(false);
  });

  it("keeps a job's own slot when it asks again, and expires slots a crashed process left behind", async () => {
    ingestSettings.maxPerOrg = 1;
    const start = Date.now();

    expect(await claimOrgSlot("org_crash", "job_a", start)).toBe(true);
    expect(await claimOrgSlot("org_crash", "job_a", start + 1000)).toBe(true);
    expect(await claimOrgSlot("org_crash", "job_b", start + 2000)).toBe(false);
    // Far past the longest fetch: job_a's slot is stale.
    expect(await claimOrgSlot("org_crash", "job_b", start + 10 * 60 * 60 * 1000)).toBe(true);
  });

  it("has no cap at 0", async () => {
    ingestSettings.maxPerOrg = 0;

    for (const job of ["job_x", "job_y", "job_z"]) expect(await claimOrgSlot("org_open", job)).toBe(true);
  });
});
