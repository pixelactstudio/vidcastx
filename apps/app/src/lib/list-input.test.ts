import { describe, expect, it } from "vitest";

import { AddressListSchema, DomainListSchema, formatList, parseList } from "#app/lib/list-input";

describe("parseList", () => {
  it("splits on lines and commas, trims and drops blanks and repeats", () => {
    expect(parseList(" example.com\n\n*.acme.io, example.com\r\nfoo.dev ")).toEqual([
      "example.com",
      "*.acme.io",
      "foo.dev",
    ]);
    expect(parseList("   ")).toEqual([]);
  });
});

describe("formatList", () => {
  it("puts one entry per line", () => {
    expect(formatList(["a.com", "b.com"])).toBe("a.com\nb.com");
    expect(formatList(null)).toBe("");
  });
});

describe("DomainListSchema", () => {
  it("accepts host names and subdomain wildcards", () => {
    expect(DomainListSchema.safeParse("example.com\n*.acme.io\nlocalhost").success).toBe(true);
    expect(DomainListSchema.safeParse("").success).toBe(true);
  });

  it("names the first entry that is not a host name", () => {
    const result = DomainListSchema.safeParse("example.com\nhttps://acme.io/page");
    expect(result.error?.issues[0]?.message).toContain('"https://acme.io/page" is not a host name');
  });

  it("allows at most 50 domains", () => {
    const many = Array.from({ length: 51 }, (_, index) => `site${String(index)}.com`).join("\n");
    expect(DomainListSchema.safeParse(many).error?.issues[0]?.message).toBe("Use at most 50 entries");
  });
});

describe("AddressListSchema", () => {
  it("accepts addresses and ranges of both families", () => {
    expect(AddressListSchema.safeParse("203.0.113.7\n10.0.0.0/8\n2001:db8::/32").success).toBe(true);
  });

  it("names an entry that is not an address", () => {
    expect(AddressListSchema.safeParse("office").error?.issues[0]?.message).toContain('"office"');
  });
});
