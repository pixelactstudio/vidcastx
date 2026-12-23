import { describe, expect, it } from "vitest";

import { greetingFor } from "./greeting";

describe("greetingFor", () => {
  it("follows the clock", () => {
    expect([4, 5, 11, 12, 17, 18, 23].map((hour) => greetingFor(hour))).toEqual([
      "Good evening",
      "Good morning",
      "Good morning",
      "Good afternoon",
      "Good afternoon",
      "Good evening",
      "Good evening",
    ]);
  });
});
