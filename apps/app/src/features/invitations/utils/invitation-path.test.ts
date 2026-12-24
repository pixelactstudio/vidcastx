import { describe, expect, it } from "vitest";

import { describeInvitationError, invitationPath } from "./invitation-path";

describe("invitationPath", () => {
  it("is the accept page for the invitation", () => {
    expect(invitationPath("inv_123")).toBe("/accept-invitation/inv_123");
  });

  it("encodes characters that are not safe in a path", () => {
    expect(invitationPath("a/b c")).toBe("/accept-invitation/a%2Fb%20c");
  });
});

describe("describeInvitationError", () => {
  it("explains a wrong-account failure and tells the person what to do", () => {
    const text = describeInvitationError(403);
    expect(text.title).toBe("This invitation is for another email address");
    expect(text.signOutHelps).toBe(true);
  });

  it("treats a missing, expired or used invitation as gone", () => {
    for (const status of [400, 404]) {
      const text = describeInvitationError(status);
      expect(text.title).toBe("This invitation is no longer valid");
      expect(text.signOutHelps).toBe(false);
    }
  });

  it("falls back to a generic failure for anything else, which asking again may fix", () => {
    expect(describeInvitationError(500).canRetry).toBe(true);
    expect(describeInvitationError(404).canRetry).toBe(false);
    expect(describeInvitationError(500).title).toBe("Could not load the invitation");
    expect(describeInvitationError(undefined).title).toBe("Could not load the invitation");
  });
});
