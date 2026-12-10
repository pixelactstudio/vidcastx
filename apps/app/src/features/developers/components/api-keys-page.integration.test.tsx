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
    lastUsedAt: null,
    revokedAt: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    createdBy: { name: "Ada Admin", email: "ada@example.com" },
    ...overrides,
  };
}

/** A fake API whose key list changes as keys are created and revoked, like the real one. */
function fakeKeyServer(initial: ApiKeyItem[]): { api: FakeApi; keys: ApiKeyItem[] } {
  const keys = [...initial];
  const api = installFakeApi()
    .on("GET", "/api/v1/api-keys", () => reply({ keys }))
    .on("POST", "/api/v1/api-keys", ({ body }) => {
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : "";
      const created = apiKey({ id: "key_new", name, prefix: "vcx_live_zz99" });
      keys.push(created);
      return reply({ ...created, secret: SECRET });
    })
    .on("PATCH", "/api/v1/api-keys/:id", ({ body }, { id }) => {
      const index = keys.findIndex((key) => key.id === id);
      const key = keys[index];
      if (!key) return failure(404, "API key not found");
      const name = typeof body === "object" && body !== null && "name" in body ? String(body.name) : key.name;
      keys[index] = { ...key, name };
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
    expect(ci.getByText("vcx_live_ab12…")).toBeVisible();
    expect(ci.getByText("Never")).toBeVisible();
    const staging = within(screen.getByRole("row", { name: /Staging/ }));
    expect(staging.getByText("Dec 5, 2026")).toBeVisible();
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
    expect(within(reveal).getByLabelText("Secret")).toHaveValue(SECRET);
    expect(within(reveal).getByText(/only time the secret is shown/)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/api-keys").map((request) => request.body)).toEqual([
      { name: "Deploy script" },
    ]);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent(SECRET);
    const row = within(await screen.findByRole("row", { name: /Deploy script/ }));
    expect(row.getByText("vcx_live_zz99…")).toBeVisible();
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
    expect(screen.getByLabelText("Secret")).toHaveValue(SECRET);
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
    const row = within(await screen.findByRole("row", { name: /CI pipeline/ }));

    await user.click(row.getByRole("button", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    expect(within(confirm).getByText(/"CI pipeline" stops working right away/)).toBeVisible();
    await user.click(within(confirm).getByRole("button", { name: "Revoke key" }));

    await waitFor(() => {
      expect(within(screen.getByRole("row", { name: /CI pipeline/ })).getByText("Revoked")).toBeVisible();
    });
    expect(
      within(screen.getByRole("row", { name: /CI pipeline/ })).queryByRole("button", { name: "Revoke" }),
    ).not.toBeInTheDocument();
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(1);
  });

  test("shows who created each key", async () => {
    fakeKeyServer([apiKey(), apiKey({ id: "key_gone", name: "Legacy", createdBy: null })]);
    await renderInApp(<ApiKeysPage />);

    const ci = within(await screen.findByRole("row", { name: /CI pipeline/ }));
    expect(ci.getByText("Ada Admin")).toHaveAttribute("title", "ada@example.com");
    expect(within(screen.getByRole("row", { name: /Legacy/ })).getByText("A former member")).toBeInTheDocument();
  });

  test("renames a key", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const row = within(await screen.findByRole("row", { name: /CI pipeline/ }));

    await user.click(row.getByRole("button", { name: "Rename CI pipeline" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename the API key" });
    const input = within(dialog).getByLabelText("Name");
    expect(input).toHaveValue("CI pipeline");
    await user.clear(input);
    await user.type(input, "Deploy bot");
    await user.click(within(dialog).getByRole("button", { name: "Rename" }));

    expect(await screen.findByRole("row", { name: /Deploy bot/ })).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/api-keys/key_ci")).toHaveLength(1);
  });

  test("leaves a key alone when the revoke is cancelled", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    const { user } = await renderInApp(<ApiKeysPage />);
    const row = within(await screen.findByRole("row", { name: /CI pipeline/ }));

    await user.click(row.getByRole("button", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Revoke this key?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(api.requestsTo("DELETE", "/api/v1/api-keys/key_ci")).toHaveLength(0);
    expect(row.getByRole("button", { name: "Revoke" })).toBeVisible();
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const { api } = fakeKeyServer([apiKey()]);
    await renderInApp(<ApiKeysPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Create key" })).not.toBeInTheDocument();
    expect(api.requests).toHaveLength(0);
  });
});
