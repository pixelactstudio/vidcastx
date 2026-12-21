import { expect, test } from "vitest";

import { toCsv } from "./download-csv";

test("quotes separators and keeps formulas as text", () => {
  expect(
    toCsv(
      ["Video", "Views"],
      [
        ['Q4 "all hands", part 1', 12],
        ["=HYPERLINK(1)", -3],
      ],
    ),
  ).toBe('Video,Views\r\n"Q4 ""all hands"", part 1",12\r\n\'=HYPERLINK(1),-3');
});
