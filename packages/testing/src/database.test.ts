import { describe, expect, it } from "vitest";

import { assertTestDatabase, quoteIdentifier, withDatabaseName } from "./database";
import { fileDatabaseName, templateDatabaseName } from "./postgres";
import { databaseForClaim, REDIS_DATABASES } from "./redis";

describe("test database names", () => {
  it("gives each file of a run its own database that passes the test guard", () => {
    const first = fileDatabaseName("run1");
    const second = fileDatabaseName("run1");

    expect(first).not.toBe(second);
    expect(first).toMatch(/^vidcastx_run1_[0-9a-f]{8}_test$/);
    expect(() => {
      assertTestDatabase(first);
    }).not.toThrow();
  });

  it("refuses a database whose name does not end in _test", () => {
    expect(() => {
      assertTestDatabase("vidcastx");
    }).toThrow('Refusing to touch database "vidcastx"');
    expect(() => {
      assertTestDatabase(templateDatabaseName("abc"));
    }).toThrow();
  });

  it("quotes identifiers and swaps the database in a URL", () => {
    expect(quoteIdentifier('a"b')).toBe('"a""b"');
    expect(withDatabaseName("postgresql://u:p@host:5432/one?sslmode=disable", "two")).toBe(
      "postgresql://u:p@host:5432/two?sslmode=disable",
    );
  });
});

describe("Redis database claims", () => {
  it("never hands out database 0, which holds the counter", () => {
    expect(databaseForClaim(1)).toBe(1);
    expect(databaseForClaim(REDIS_DATABASES - 1)).toBe(REDIS_DATABASES - 1);
    expect(databaseForClaim(REDIS_DATABASES)).toBe(1);
  });
});
