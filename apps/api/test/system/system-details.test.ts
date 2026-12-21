import { hostOf, infoField } from "@server/modules/v1/system/details";
import { describe, expect, it } from "vitest";

describe("system details", () => {
  it("keeps only the host and port of a connection address", () => {
    expect(hostOf("postgres://vidcastx:s3cret@db:5432/app?sslmode=require")).toBe("db:5432");
    expect(hostOf("not a url")).toBeNull();
  });

  it("reads one field of Redis INFO", () => {
    expect(infoField("# Server\r\nredis_version:7.4.1\r\nused_memory:1024\r\n", "redis_version")).toBe("7.4.1");
    expect(infoField("", "used_memory")).toBeNull();
  });
});
