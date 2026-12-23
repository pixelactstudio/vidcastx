// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { SigningKeyItem } from "#app/features/developers/api/signing-key-queries";
import type { FakeApi } from "#app/test/fake-api";
import { SigningKeysPage } from "#app/features/developers/components/signing-keys-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

// A made-up key body, put together at runtime so secret scanners do not read it as a real key.
const PEM_LABEL = ["PRIVATE", "KEY"].join(" ");
const PRIVATE_KEY = `-----BEGIN ${PEM_LABEL}-----\nMIIEvQIBADANBgkqhkiG9w0BAQEFAASC\n-----END ${PEM_LABEL}-----\n`;

function signingKey(overrides: Partial<SigningKeyItem> = {}): SigningKeyItem {
  return {
    id: "skey_web",
    name: "Web server",
    algorithm: "RS256",
    publicKey: "-----BEGIN PUBLIC KEY-----\nMIIBIjAN\n-----END PUBLIC KEY-----\n",
    lastUsedAt: null,
    revokedAt: null,
    createdBy: { name: "Ada Admin" },
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

/** A fake API whose key list changes as keys are created and revoked, like the real one. */
function fakeSigningKeyServer(initial: SigningKeyItem[]): FakeApi {
  const keys = [...initial];
  return installFakeApi()
    .on("GET", "/api/v1/signing-keys", () => reply({ signingKeys: keys }))
    .on("POST", "/api/v1/signing-keys", ({ body }) => {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      const created = signingKey({ id: "skey_new", name });
      keys.unshift(created);
      return reply({ ...created, privateKey: PRIVATE_KEY });
    })
    .on("DELETE", "/api/v1/signing-keys/:id", (_request, { id }) => {
      const index = keys.findIndex((key) => key.id === id);
      const key = keys[index];
      if (!key) return failure(404, "Signing key not found");
      keys[index] = { ...key, revokedAt: new Date("2026-12-08T09:00:00Z") };
      return reply({ status: "revoked", id });
    });
}

/** The key table: jsdom also renders the phone's list beside it. */
async function table() {
  return within(await screen.findByRole("table", { name: "Signing keys" }));
}

describe("signing keys page", () => {
  test("lists each key with its key ID and when it was last used", async () => {
    fakeSigningKeyServer([
      signingKey(),
      signingKey({ id: "skey_old", name: "Old", lastUsedAt: new Date("2026-12-05T10:00:00Z") }),
    ]);
    await renderInApp(<SigningKeysPage />);

    const rows = await table();
    const web = within(rows.getByRole("row", { name: /Web server/ }));
    // Once in its column, once under the name where the column is hidden.
    expect(web.getAllByText("skey_web")).not.toHaveLength(0);
    expect(web.getByRole("button", { name: "Copy the key ID of Web server" })).toBeVisible();
    expect(web.getByText("Never")).toBeVisible();
    expect(web.getByTitle("Created by Ada Admin")).toBeVisible();
    expect(web.getByText("Active")).toBeVisible();
    expect(within(rows.getByRole("row", { name: /Old/ })).getByText("Dec 5, 2026")).toBeVisible();
  });

  test("invites the first key when there are none", async () => {
    fakeSigningKeyServer([]);
    await renderInApp(<SigningKeysPage />);

    expect(await screen.findByText("No signing keys yet")).toBeVisible();
  });

  test("shows a new key's private key once, whole", async () => {
    const api = fakeSigningKeyServer([]);
    const { user } = await renderInApp(<SigningKeysPage />);
    await screen.findByText("No signing keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog", { name: "Create a signing key" });
    await user.type(within(dialog).getByLabelText("Name"), "  Edge worker  ");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new private key" });
    expect(within(reveal).getByLabelText("Private key").textContent).toBe(PRIVATE_KEY);
    expect(api.requestsTo("POST", "/api/v1/signing-keys").map((request) => request.body)).toEqual([
      { name: "Edge worker" },
    ]);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent("MIIEvQIBADANBgkqhkiG9w0BAQEFAASC");
    expect((await table()).getByRole("row", { name: /Edge worker/ })).toBeVisible();
  });

  test("asks for a name before creating a key", async () => {
    const api = fakeSigningKeyServer([]);
    const { user } = await renderInApp(<SigningKeysPage />);
    await screen.findByText("No signing keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    expect(await within(dialog).findByText("Enter a name")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/signing-keys")).toHaveLength(0);
  });

  test("revokes a key after confirmation and marks it revoked", async () => {
    const api = fakeSigningKeyServer([signingKey()]);
    const { user } = await renderInApp(<SigningKeysPage />);
    const row = within((await table()).getByRole("row", { name: /Web server/ }));

    await user.click(row.getByRole("button", { name: "Revoke Web server" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this signing key?" });
    await user.click(within(confirm).getByRole("button", { name: "Revoke key" }));

    const rows = await table();
    await waitFor(() => {
      expect(within(rows.getByRole("row", { name: /Web server/ })).getByText("Revoked")).toBeVisible();
    });
    expect(api.requestsTo("DELETE", "/api/v1/signing-keys/skey_web")).toHaveLength(1);
  });

  test("says why the keys could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/signing-keys", failure(500, "The database is unavailable"));
    await renderInApp(<SigningKeysPage />);

    expect(await screen.findByText("Could not load the signing keys")).toBeVisible();
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const api = fakeSigningKeyServer([signingKey()]);
    await renderInApp(<SigningKeysPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
