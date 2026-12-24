import { describe, expect, test } from "vitest";

import { authErrorMessage, soleOwnerOf } from "./auth-errors";

describe("authErrorMessage", () => {
  test("rewords a wrong password and a wrong code", () => {
    expect(authErrorMessage(new Error("Invalid password"))).toBe("This is not your password.");
    expect(authErrorMessage(new Error("Invalid code"))).toBe(
      "This code is not right. Wait for the next one and try again.",
    );
  });

  test("keeps any other message", () => {
    expect(authErrorMessage(new Error("Too many requests"))).toBe("Too many requests");
  });
});

describe("soleOwnerOf", () => {
  test("names the organizations the account is the only owner of", () => {
    const error = new Error(
      "You are the only owner of Acme, St. Mary's. Make someone else an owner or delete the organization first.",
    );
    expect(soleOwnerOf(error)).toBe("Acme, St. Mary's");
  });

  test("is null for another error", () => {
    expect(soleOwnerOf(new Error("Invalid password"))).toBeNull();
  });
});
