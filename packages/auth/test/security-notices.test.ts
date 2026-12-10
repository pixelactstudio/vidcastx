import { describe, expect, it, vi } from "vitest";

import { previousEmail, sendNotice, signedOutOtherSessions } from "../src/security-notices";

function part(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** An unsigned token with these claims; the hook only runs once `/verify-email` has checked the signature. */
function token(claims: Record<string, string>): string {
  return `${part({ alg: "HS256" })}.${part(claims)}.signature`;
}

const ada = { id: "u1", email: "ada@newco.example" };

describe("previousEmail", () => {
  it("is the signed-in user's address when /change-email changed it at once", () => {
    const request = { path: "/change-email", query: undefined, sessionUser: { id: "u1", email: "ada@example.com" } };
    expect(previousEmail(ada, request)).toBe("ada@example.com");
  });

  it("is null when /change-email only sent a link", () => {
    const request = { path: "/change-email", query: undefined, sessionUser: { id: "u1", email: "ada@newco.example" } };
    expect(previousEmail(ada, request)).toBeNull();
  });

  it("is the link's old address when /verify-email made the change", () => {
    const query = { token: token({ email: "ada@example.com", updateTo: "ada@newco.example" }) };
    expect(previousEmail(ada, { path: "/verify-email", query, sessionUser: null })).toBe("ada@example.com");
  });

  it("is null for a plain verification link and for other routes", () => {
    const query = { token: token({ email: "ada@newco.example" }) };
    expect(previousEmail(ada, { path: "/verify-email", query, sessionUser: null })).toBeNull();
    expect(previousEmail(ada, { path: "/update-user", query: undefined, sessionUser: null })).toBeNull();
    expect(previousEmail(ada, { path: undefined, query: undefined, sessionUser: null })).toBeNull();
  });
});

describe("signedOutOtherSessions", () => {
  it("reads revokeOtherSessions from the request body", () => {
    expect(signedOutOtherSessions({ revokeOtherSessions: true })).toBe(true);
    expect(signedOutOtherSessions({ revokeOtherSessions: false })).toBe(false);
    expect(signedOutOtherSessions({})).toBe(false);
    expect(signedOutOtherSessions(undefined)).toBe(false);
  });
});

describe("sendNotice", () => {
  it("logs a failure instead of throwing", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("queue down");

    await expect(sendNotice("password changed", Promise.reject(failure))).resolves.toBeUndefined();

    expect(logged).toHaveBeenCalledWith("[auth] Could not send the password changed notice", failure);
    logged.mockRestore();
  });
});
