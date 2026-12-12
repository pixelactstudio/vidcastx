import { describe, expect, it } from "vitest";

import { invitationLink, isInvitationExpired } from "./invitation";

describe("invitationLink", () => {
  it("points at the accept page on the web app", () => {
    expect(invitationLink("https://videos.example.com/", "inv_1")).toBe(
      "https://videos.example.com/accept-invitation/inv_1",
    );
  });
});

describe("isInvitationExpired", () => {
  const now = new Date("2026-12-10T12:00:00.000Z");

  it("is false before the expiry and true from it on", () => {
    expect(isInvitationExpired("2026-12-10T12:00:01.000Z", now)).toBe(false);
    expect(isInvitationExpired("2026-12-10T12:00:00.000Z", now)).toBe(true);
    expect(isInvitationExpired(new Date("2026-12-01T00:00:00.000Z"), now)).toBe(true);
  });
});
