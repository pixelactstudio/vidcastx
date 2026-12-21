// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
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

describe("API keys page", () => {
  test("lists each key by name and prefix, with when it was last used", async () => {
    fakeKeyServer([apiKey(), apiKey({ id: "key_old", name: "Staging", lastUsedAt: new Date("2026-12-05T10:00:00Z") })]);
    await renderInApp(<ApiKeysPage />);

    const ci = within(await screen.findByRole("row", { name: /CI pipeline/ }));
    expect(ci.getByText("vcx_live_ab12••••")).toBeVisible();
    // Never used, never expires.
    expect(ci.getAllByText("Never")).toHaveLength(2);
    expect(ci.getByText("Full access")).toBeVisible();
    const staging = within(screen.getByRole("row", { name: /Staging/ }));
    expect(staging.getByText(/ago|yesterday|just now/)).toBeVisible();
    expect(ci.getByText("Owner key")).toBeVisible();
  });

  test("invites the first key when there are none", async () => {
    fakeKeyServer([]);
    await renderInApp(<ApiKeysPage />);

    expect(await screen.findByText("No API keys yet")).toBeVisible();
  });

  test("says why the keys could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/api-keys", failure(500, "The database is unavailable"));
    await renderInApp(<ApiKeysPage />);

    expect(await screen.findByText("Could not load the API keys")).toBeVisible();
    expect(screen.getByText("The database is unavailable")).toBeVisible();
  });

  test("shows a new key's secret once, then only its prefix", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog", { name: "Create an API key" });
    await user.type(within(dialog).getByLabelText("Name"), "  Deploy script  ");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new API key" });
    expect(within(reveal).getByLabelText("API key")).toHaveValue(SECRET);
    expect(within(reveal).getByText(/It is not shown again/)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys").map((request) => request.body)).toEqual([
      { name: "Deploy script", scopes: ["admin"] },
    ]);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent(SECRET);
    const row = within(await screen.findByRole("row", { name: /Deploy script/ }));
    expect(row.getByText("vcx_live_zz99••••")).toBeVisible();
  });

  test("does not close the secret dialog when the click lands outside it", async () => {
    fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");
    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Deploy script");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));
    await screen.findByRole("alertdialog", { name: "Your new API key" });

    await user.keyboard("{Escape}");

    expect(screen.getByRole("alertdialog", { name: "Your new API key" })).toBeVisible();
    expect(screen.getByLabelText("API key")).toHaveValue(SECRET);
  });

  test("asks for a name before creating a key", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    expect(await within(dialog).findByText("Enter a name")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(0);
  });

  test("keeps the create dialog open when the API refuses the key", async () => {
    const { api } = fakeKeyServer([]);
    api.on("POST", "/api/v1/api-keys", failure(403, "Only admins can create keys"));
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Name"), "Deploy script");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(1);
    });
    expect(screen.getByRole("dialog", { name: "Create an API key" })).toBeVisible();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  test("revokes a key after confirmation and marks it revoked", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await user.click(await screen.findByRole("button", { name: "Actions for CI pipeline" }));
    await user.click(await screen.findByRole("menuitem", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    expect(within(confirm).getByText(/"CI pipeline" gets 401 errors right away/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Revoke key" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Actions for CI pipeline" })).not.toBeInTheDocument();
    });
    expect(within(screen.getByRole("row", { name: /CI pipeline/ })).getAllByText(/Revoked/)).not.toHaveLength(0);
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(1);
  });

  test("shows who created each key", async () => {
    fakeKeyServer([apiKey(), apiKey({ id: "key_gone", name: "Legacy", createdBy: null })]);
    await renderInApp(<ApiKeysPage />);

    const ci = within(await screen.findByRole("row", { name: /CI pipeline/ }));
    expect(ci.getByText("Ada Admin")).toHaveAttribute("title", "ada@example.com");
    expect(within(screen.getByRole("row", { name: /Legacy/ })).getByText("A former member")).toBeInTheDocument();
  });

  test("creates a key with only the access it needs, that expires", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog", { name: "Create an API key" });
    await user.type(within(dialog).getByLabelText("Name"), "Uploader");
    await user.click(within(dialog).getByRole("switch", { name: "Full access" }));
    await user.click(within(within(dialog).getByLabelText("Uploads")).getByRole("radio", { name: "Write" }));
    await user.click(within(within(dialog).getByLabelText("Videos")).getByRole("radio", { name: "Read" }));
    await user.selectOptions(within(dialog).getByLabelText("Expires"), "30");
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    await screen.findByRole("alertdialog", { name: "Your new API key" });
    const [request] = api.requestsTo("POST", "/api/v1/api-keys");
    expect(request?.body).toMatchObject({ name: "Uploader", scopes: ["videos:read", "uploads:write"] });
    expect(request?.body).toHaveProperty("expiresAt", expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/));
  });

  test("refuses a restricted key with no access at all", async () => {
    const { api } = fakeKeyServer([]);
    const { user } = await renderInApp(<ApiKeysPage />);
    await screen.findByText("No API keys yet");

    await user.click(screen.getByRole("button", { name: "Create key" }));
    const dialog = await screen.findByRole("dialog", { name: "Create an API key" });
    await user.type(within(dialog).getByLabelText("Name"), "Nothing");
    await user.click(within(dialog).getByRole("switch", { name: "Full access" }));
    await user.click(within(dialog).getByRole("button", { name: "Create key" }));

    expect(await within(dialog).findByText(/at least one resource/)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys")).toHaveLength(0);
  });

  test("shows a key's access and when it expires", async () => {
    fakeKeyServer([
      apiKey({ scopes: ["videos:write", "webhooks:read"], expiresAt: new Date("2030-01-15T00:00:00Z") }),
      apiKey({ id: "key_old", name: "Old", expiresAt: new Date("2020-01-01T00:00:00Z") }),
    ]);
    await renderInApp(<ApiKeysPage />);

    const ci = within(await screen.findByRole("row", { name: /CI pipeline/ }));
    expect(ci.getByText("Videos · Webhooks read")).toBeVisible();
    expect(ci.getByText("Jan 15, 2030")).toBeVisible();
    expect(within(screen.getByRole("row", { name: /Old/ })).getByText("Expired")).toBeVisible();
  });

  test("edits a key's name and access", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await user.click(await screen.findByRole("button", { name: "Actions for CI pipeline" }));
    await user.click(await screen.findByRole("menuitem", { name: "Edit" }));
    const dialog = await screen.findByRole("dialog", { name: "Edit the API key" });
    const input = within(dialog).getByLabelText("Name");
    expect(input).toHaveValue("CI pipeline");
    // The expiry is shown, not changed.
    expect(within(dialog).getByLabelText("Expires")).toBeDisabled();
    await user.clear(input);
    await user.type(input, "Deploy bot");
    await user.click(within(dialog).getByRole("radio", { name: "Only what this key needs" }));
    await user.click(within(dialog).getByRole("checkbox", { name: "Playback: write" }));
    await user.click(within(dialog).getByRole("button", { name: "Save changes" }));

    const edited = within(await screen.findByRole("row", { name: /Deploy bot/ }));
    expect(edited.getByText("Playback")).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/api-keys/key_ci").map((request) => request.body)).toEqual([
      { name: "Deploy bot", scopes: ["playback:write"] },
    ]);
  });

  test("leaves a key alone when the revoke is cancelled", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);

    await user.click(await screen.findByRole("button", { name: "Actions for CI pipeline" }));
    await user.click(await screen.findByRole("menuitem", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Actions for CI pipeline" })).toBeVisible();
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    await renderInApp(<ApiKeysPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create key" })).not.toBeInTheDocument();
    expect(api.requests).toHaveLength(0);
  });
});
