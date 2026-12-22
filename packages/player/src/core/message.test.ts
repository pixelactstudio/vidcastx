import { describe, expect, it } from "vitest";

import { messageText } from "./message";
import { FAILURE_MESSAGES } from "./metadata";

describe("messageText", () => {
  it("joins the title and the sentence", () => {
    expect(messageText(FAILURE_MESSAGES["bad-token"])).toBe(
      "This link has expired. Ask the person who shared it for a new link.",
    );
    expect(messageText(FAILURE_MESSAGES["not-ready"])).toBe("This video is not ready to play yet.");
  });
});
