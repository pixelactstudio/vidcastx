import { describe, expect, it } from "vitest";

import { jsonTokens } from "./json-tokens";

describe("jsonTokens", () => {
  it("tells keys, strings and literals apart without losing a character", () => {
    const json = JSON.stringify({ type: "video.ready", chapters: 5, ok: true, note: 'say "hi": 1' }, null, 2);
    const tokens = jsonTokens(json);

    expect(tokens.map((token) => token.text).join("")).toBe(json);
    expect(tokens.filter((token) => token.kind === "key").map((token) => token.text)).toEqual([
      '"type"',
      '"chapters"',
      '"ok"',
      '"note"',
    ]);
    expect(tokens.filter((token) => token.kind === "literal").map((token) => token.text)).toEqual(["5", "true"]);
    expect(tokens.filter((token) => token.kind === "string")).toHaveLength(2);
  });
});
