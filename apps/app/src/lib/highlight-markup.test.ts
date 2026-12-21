import { expect, test } from "vitest";

import { highlightMarkup } from "./highlight-markup";

test("tells tags, attributes and strings apart and loses nothing", () => {
  const code = '<vidcastx-player playback-id="pb_1" muted></vidcastx-player>';
  const tokens = highlightMarkup(code);
  expect(tokens.map((token) => token.text).join("")).toBe(code);
  expect(tokens.slice(0, 4)).toEqual([
    { kind: "tag", text: "<vidcastx-player" },
    { kind: "plain", text: " " },
    { kind: "attribute", text: "playback-id" },
    { kind: "plain", text: "=" },
  ]);
  expect(tokens[4]).toEqual({ kind: "string", text: '"pb_1"' });
});
