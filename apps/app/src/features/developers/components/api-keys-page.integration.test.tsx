// @vitest-environment jsdom
import { act, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { ApiKeyItem } from "#app/features/developers/api/api-key-queries";
import type { FakeApi } from "#app/test/fake-api";
import { ApiKeysPage } from "#app/features/developers/components/api-keys-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const SECRET = "vcx_live_ab12CDEFghijKLMNopqrSTUVwxyz0123";

function apiKey(overrides: Partial<ApiKeyItem> = {}): ApiKeyItem {
  return {
    id: "key_ci",
    name: "CI pipeline",
    prefix: "vcx_live_ab12",
    type: "owner",
    scopes: ["admin"],
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    createdBy: { name: "Ada Admin", email: "ada@example.com" },
    ...overrides,
  };
}

/** The scopes a request body carries, or the default full access. */
function scopesOf(body: unknown): ApiKeyItem["scopes"] {
  if (typeof body !== "object" || body === null || !("scopes" in body) || !Array.isArray(body.scopes)) return ["admin"];
  return body.scopes.filter((scope): scope is ApiKeyItem["scopes"][number] => typeof scope === "string");
}

/** A fake API whose key list changes as keys are created and revoked, like the real one. */
function fakeKeyServer(initial: ApiKeyItem[]): { api: FakeApi; keys: ApiKeyItem[] } {
  const keys = [...initial];
  const api = installFakeApi()
    .on("GET", "/api/v1/api-keys", () => reply({ keys }))
    .on("POST", "/api/v1/api-keys", ({ body }) => {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      const expiresAt =
        typeof body === "object" && body !== null && "expiresAt" in body && typeof body.expiresAt === "string"
          ? new Date(body.expiresAt)
          : null;
      const created = apiKey({ id: "key_new", name, prefix: "vcx_live_zz99", scopes: scopesOf(body), expiresAt });
      keys.push(created);
      return reply({ ...created, secret: SECRET });
    })
    .on("PATCH", "/api/v1/api-keys/:id", ({ body }, { id }) => {
      const index = keys.findIndex((key) => key.id === id);
      const key = keys[index];
      if (!key) return failure(404, "API key not found");
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : key.name;
      keys[index] = { ...key, name, scopes: scopesOf(body) };
      return reply(keys[index]);
    })
    .on("DELETE", "/api/v1/api-keys/:id", (_request, { id }) => {
      const index = keys.findIndex((key) => key.id === id);
      const key = keys[index];
      if (!key) return failure(404, "API key not found");
      keys[index] = { ...key, revokedAt: new Date("2026-12-08T09:00:00Z") };
      return reply({ status: "revoked", id });
    });
  return { api, keys };
}

/** The key table: jsdom also renders the phone's list beside it. */
async function table() {
  return within(await screen.findByRole("table", { name: "API keys" }));
}

/** The table row of the key with this name. */
async function row(name: RegExp) {
  return within((await table()).getByRole("row", { name }));
}

/** Opens a key's menu and picks an item. */
async function pick(user: Awaited<ReturnType<typeof renderInApp>>["user"], name: string, item: string) {
  await user.click((await table()).getByRole("button", { name: `Actions for ${name}` }));
  await user.click(await screen.findByRole("menuitem", { name: item }));
}

/** Opens the create dialog from the empty state and names the key. */
async function startKey(user: Awaited<ReturnType<typeof renderInApp>>["user"], name: string) {
  await screen.findByText("No API keys yet");
  await user.click(screen.getByRole("button", { name: "Create key" }));
  const dialog = await screen.findByRole("dialog", { name: "Create an API key" });
  if (name) await user.type(within(dialog).getByLabelText("Name"), name);
  return within(dialog);
}

/** Picks a level for one resource in the access table. */
function accessFor(dialog: Awaited<ReturnType<typeof startKey>>, resource: string, level: string) {
  return within(dialog.getByRole("radiogroup", { name: resource })).getByRole("radio", { name: level });
}

describe("API keys page", () => {
  test("keeps the keys on screen when a refresh fails", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { queryClient } = await renderInApp(<ApiKeysPage />);
    expect((await row(/CI pipeline/)).getByText("CI pipeline")).toBeVisible();

    api.on("GET", "/api/v1/api-keys", failure(503, "Try later"));
    await act(() => queryClient.refetchQueries());

    expect((await row(/CI pipeline/)).getByText("CI pipeline")).toBeVisible();
    expect(screen.queryByText("Could not load the API keys")).not.toBeInTheDocument();
  });

  test("lists each key by name and prefix, with when it was last used", async () => {
    fakeKeyServer([apiKey(), apiKey({ id: "key_old", name: "Staging", lastUsedAt: new Date("2026-12-05T10:00:00Z") })]);
    await renderInApp(<ApiKeysPage />);

    const ci = await row(/CI pipeline/);
    expect(ci.getByText("vcx_live_ab12…")).toBeVisible();
    // Never used, never expires.
    expect(ci.getAllByText("Never")).toHaveLength(2);
    expect(ci.getByText("Full access")).toBeVisible();
    expect(ci.getByText("Created by Ada Admin · Owner key")).toHaveAttribute("title", "ada@example.com");
    // Once in its column, once under the name where the column is hidden.
    expect((await row(/Staging/)).getAllByText("Dec 5, 2026")).not.toHaveLength(0);
  });

  test("says who created a key whose creator has left", async () => {
    fakeKeyServer([apiKey({ createdBy: null, type: "service" })]);
    await renderInApp(<ApiKeysPage />);

    expect((await row(/CI pipeline/)).getByText("Created by a former member")).toBeVisible();
  });

  test("invites the first key when there are none", async () => {
    fakeKeyServer([]);
    await renderInApp(<ApiKeysPage />);

    expect(await screen.findByText("No API keys yet")).toBeVisible();
  });

  test("says why the keys could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/api-keys", failure(500, "The database is unavailable."));
    await renderInApp(<ApiKeysPage />);

    expect(await screen.findByText("Could not load the API keys")).toBeVisible();
    expect(screen.getByText(/The database is unavailable\. Your keys keep working\./)).toBeVisible();
  });

  test("gives the focus back to the button after the create dialog is left", async () => {
    fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await table();
    const open = screen.getByRole("button", { name: "Create key" });
    await user.click(open);
    const dialog = await screen.findByRole("dialog", { name: "Create an API key" });
    await waitFor(() => {
      expect(within(dialog).getByLabelText("Name")).toHaveFocus();
    });

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(open).toHaveFocus();
    });
  });

  test("shows a new key's secret once, then only its prefix", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "  Deploy script  ");
    await user.click(dialog.getByRole("button", { name: "Create key" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new API key" });
    expect(within(reveal).getByLabelText("API key")).toHaveValue(SECRET);
    expect(within(reveal).getByText("This is the only time the key is shown")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys").map((request) => request.body)).toEqual([
      { name: "Deploy script", scopes: ["admin"] },
    ]);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent(SECRET);
    expect((await row(/Deploy script/)).getByText("vcx_live_zz99…")).toBeVisible();
  });

  test("does not close the secret dialog when the click lands outside it", async () => {
    fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "Deploy script");
    await user.click(dialog.getByRole("button", { name: "Create key" }));
    await screen.findByRole("alertdialog", { name: "Your new API key" });

    await user.keyboard("{Escape}");

    expect(screen.getByRole("alertdialog", { name: "Your new API key" })).toBeVisible();
    expect(screen.getByLabelText("API key")).toHaveValue(SECRET);
  });

  test("asks for a name before creating a key", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "");
    await user.click(dialog.getByRole("button", { name: "Create key" }));

    expect(await dialog.findByText("Enter a name")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(0);
  });

  test("keeps the create dialog open when the API refuses the key", async () => {
    const { api } = fakeKeyServer([]);
    api.on("POST", "/api/v1/api-keys", failure(403, "Only admins can create keys"));
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "Deploy script");
    await user.click(dialog.getByRole("button", { name: "Create key" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(1);
    });
    expect(screen.getByRole("dialog", { name: "Create an API key" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  test("revokes a key after confirmation and marks it revoked", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await pick(user, "CI pipeline", "Revoke");
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    expect(within(confirm).getByText(/“CI pipeline” stops working right away/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Revoke key" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Actions for CI pipeline" })).not.toBeInTheDocument();
    });
    expect((await row(/CI pipeline/)).getByText("Revoked")).toBeVisible();
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(1);
  });

  test("creates a key with only the access it needs, that expires", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "Uploader");
    await user.click(dialog.getByRole("radio", { name: /Limited access/ }));
    await user.click(accessFor(dialog, "Uploads", "Read & write"));
    await user.click(accessFor(dialog, "Videos", "Read"));
    await user.selectOptions(dialog.getByLabelText("Expires"), "30");
    await user.click(dialog.getByRole("button", { name: "Create key" }));

    await screen.findByRole("alertdialog", { name: "Your new API key" });
    const [request] = api.requestsTo("POST", "/api/v1/api-keys");
    expect(request?.body).toMatchObject({ name: "Uploader", scopes: ["videos:read", "uploads:write"] });
    expect(request?.body).toHaveProperty("expiresAt", expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
  });

  test("refuses a restricted key with no access at all", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const dialog = await startKey(user, "Nothing");
    await user.click(dialog.getByRole("radio", { name: /Limited access/ }));
    await user.click(dialog.getByRole("button", { name: "Create key" }));

    expect(await dialog.findByText(/at least one resource/)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(0);
  });

  test("shows a key's access and when it expires", async () => {
    fakeKeyServer([
      apiKey({ scopes: ["videos:write", "webhooks:read"], expiresAt: new Date("2030-01-15T10:00:00Z") }),
      apiKey({ id: "key_old", name: "Old", expiresAt: new Date("2020-01-01T10:00:00Z") }),
    ]);
    await renderInApp(<ApiKeysPage />);

    const ci = await row(/CI pipeline/);
    expect(ci.getByText("Videos: read & write")).toBeVisible();
    expect(ci.getByText("Webhooks: read")).toBeVisible();
    expect(ci.getByText("Jan 15, 2030")).toBeVisible();
    expect((await row(/Old/)).getByText("Expired")).toBeVisible();
  });

  test("edits a key's name and access", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await pick(user, "CI pipeline", "Edit");
    const dialog = within(await screen.findByRole("dialog", { name: "Edit the API key" }));
    const input = dialog.getByLabelText("Name");
    expect(input).toHaveValue("CI pipeline");
    // The expiry cannot change, so it is not asked.
    expect(dialog.queryByLabelText("Expires")).not.toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "Deploy bot");
    await user.click(dialog.getByRole("radio", { name: /Limited access/ }));
    await user.click(accessFor(dialog, "Playback", "Read & write"));
    await user.click(dialog.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect((await row(/Deploy bot/)).getByText("Playback: read & write")).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/api-keys/key_ci").map((request) => request.body)).toEqual([
      { name: "Deploy bot", scopes: ["playback:write"] },
    ]);
  });

  test("leaves a key alone when the revoke is cancelled", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await pick(user, "CI pipeline", "Revoke");
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(0);
    expect((await table()).getByRole("button", { name: "Actions for CI pipeline" })).toBeVisible();
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    await renderInApp(<ApiKeysPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create key" })).not.toBeInTheDocument();
    expect(api.requests).toHaveLength(0);
  });
});
