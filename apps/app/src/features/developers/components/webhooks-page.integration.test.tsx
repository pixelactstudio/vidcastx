// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import { WebhooksPage } from "#app/features/developers/components/webhooks-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";
import { webhookEndpoint } from "#app/test/webhook-fixtures";

const PATHS = ["/developers/webhooks/new", "/developers/webhooks/$webhookId", "/developers/webhooks/$webhookId/edit"];

/** A fake API whose endpoint list changes as the page edits it, like the real one. */
function fakeWebhookServer(initial: WebhookEndpoint[]) {
  const webhooks = [...initial];
  return installFakeApi()
    .on("GET", "/api/v1/webhooks", () => reply({ webhooks }))
    .on("POST", "/api/v1/webhooks/:id/test", () => reply({ deliveryId: "whd_test" }))
    .on("DELETE", "/api/v1/webhooks/:id", (_request, { id }) => {
      const index = webhooks.findIndex((hook) => hook.id === id);
      if (index === -1) return failure(404, "Webhook not found");
      webhooks.splice(index, 1);
      return reply({ status: "deleted", id });
    });
}

/** The endpoint table: jsdom also renders the phone's list beside it. */
async function table() {
  return within(await screen.findByRole("table", { name: "Webhooks" }));
}

describe("Webhooks page", () => {
  test("lists endpoints with their state and the events they receive, linked to their pages", async () => {
    fakeWebhookServer([
      webhookEndpoint(),
      webhookEndpoint({
        id: "wh_dead",
        url: "https://dead.example.com/hook",
        description: null,
        enabled: false,
        events: ["video.failed", "video.deleted"],
        disabledReason: "Turned off after 5 days of failing deliveries",
      }),
      webhookEndpoint({
        id: "wh_ill",
        url: "https://ill.example.com/hook",
        failingSince: new Date("2026-12-05T10:00:00Z"),
      }),
    ]);
    await renderInApp(<WebhooksPage />, { paths: PATHS });

    const rows = await table();
    const healthy = within(rows.getByRole("row", { name: /example\.com\/hooks/ }));
    expect(healthy.getByRole("link", { name: "https://example.com/hooks/vidcastx" })).toHaveAttribute(
      "href",
      "/developers/webhooks/wh_prod",
    );
    expect(healthy.getByText("Production")).toBeVisible();
    expect(healthy.getByText("Enabled")).toBeVisible();
    expect(healthy.getByText("All events")).toBeVisible();

    const dead = within(rows.getByRole("row", { name: /dead\.example\.com/ }));
    expect(dead.getByText("Disabled")).toBeVisible();
    expect(dead.getByText("After 5 days of failing deliveries")).toBeVisible();
    expect(dead.getByText("video.failed")).toBeVisible();
    expect(dead.getByText("and 1 more")).toBeVisible();

    const ill = within(rows.getByRole("row", { name: /ill\.example\.com/ }));
    expect(ill.getByText("Failing")).toBeVisible();
    expect(ill.getByText(/Since Dec 5, 2026/)).toBeVisible();
  });

  test("invites the first endpoint when there are none", async () => {
    fakeWebhookServer([]);
    await renderInApp(<WebhooksPage />, { paths: PATHS });

    expect(await screen.findByText("No webhooks yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Add webhook" })).toHaveAttribute("href", "/developers/webhooks/new");
  });

  test("says why the endpoints could not be loaded", async () => {
    installFakeApi().on("GET", "/api/v1/webhooks", failure(400, "The database is unavailable."));
    await renderInApp(<WebhooksPage />, { paths: PATHS });

    expect(await screen.findByText("Could not load the webhooks")).toBeVisible();
    expect(screen.getByText(/Events are still sent/)).toBeVisible();
  });

  test("says when the server has webhooks turned off", async () => {
    installFakeApi().on("GET", "/api/v1/webhooks", reply({ error: "Webhooks are off", code: "feature_off" }, 404));
    await renderInApp(<WebhooksPage />, { paths: PATHS });

    expect(await screen.findByText("Webhooks are turned off on this server")).toBeVisible();
    expect(screen.queryByRole("link", { name: "Add webhook" })).not.toBeInTheDocument();
  });

  test("sends a test event from an endpoint's menu", async () => {
    const api = fakeWebhookServer([webhookEndpoint()]);
    const { user } = await renderInApp(<WebhooksPage />, { paths: PATHS });

    await user.click(
      (await table()).getByRole("button", { name: "Actions for https://example.com/hooks/vidcastx" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Send test event" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/test")).toHaveLength(1);
    });
  });

  test("deletes an endpoint after confirmation", async () => {
    const api = fakeWebhookServer([webhookEndpoint()]);
    const { user } = await renderInApp(<WebhooksPage />, { paths: PATHS });

    await user.click(
      (await table()).getByRole("button", { name: "Actions for https://example.com/hooks/vidcastx" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Delete this webhook?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete webhook" }));

    expect(await screen.findByText("No webhooks yet")).toBeVisible();
    expect(api.requestsTo("DELETE", "/api/v1/webhooks/wh_prod")).toHaveLength(1);
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const api = fakeWebhookServer([webhookEndpoint()]);
    await renderInApp(<WebhooksPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
