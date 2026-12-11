import { API_ROLES, parseApiRoles } from "@server/lib/roles";
import { describe, expect, it } from "vitest";

describe("parseApiRoles (CFGP-14)", () => {
  it("runs everything by default", () => {
    expect([...(parseApiRoles(undefined) ?? [])]).toEqual([...API_ROLES]);
    expect([...(parseApiRoles("all") ?? [])]).toEqual([...API_ROLES]);
  });

  it("takes a subset, so HTTP replicas and a worker process can be split", () => {
    expect([...(parseApiRoles("http") ?? [])]).toEqual(["http"]);
    expect([...(parseApiRoles(" Webhooks, ingest ,cron") ?? [])]).toEqual(["webhooks", "ingest", "cron"]);
    expect([...(parseApiRoles("email") ?? [])]).toEqual(["email"]);
  });

  it("refuses an unknown role", () => {
    expect(parseApiRoles("http,workers")).toBeNull();
  });
});
