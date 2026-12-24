// @vitest-environment jsdom
import { useState } from "react";
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import type { DeliveryFilters, WebhookDelivery, WebhookDetail } from "#app/features/developers/api/webhook-queries";
import { WebhookPage } from "#app/features/developers/components/webhook-page";
import { keepNewSecret, peekNewSecret } from "#app/features/developers/utils/new-secret";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";
import { SIGNING_SECRET, webhookDelivery, webhookDetail } from "#app/test/webhook-fixtures";

const PATHS = [
  "/developers/webhooks",
  "/developers/webhooks/$webhookId/edit",
  "/developers/webhooks/$webhookId/deliveries/$deliveryId",
  "/videos/$videoId",
];

function Page() {
  const [filters, setFilters] = useState<DeliveryFilters>({});
  return <WebhookPage webhookId="wh_prod" filters={filters} onFiltersChange={setFilters} />;
}

/** A fake API with one endpoint and its log. */
function fakeEndpoint(endpoint: WebhookDetail, deliveries: WebhookDelivery[] = [webhookDelivery()]) {
  let current = endpoint;
  return installFakeApi()
    .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
    .on("GET", "/api/v1/webhooks/:id", () => reply(current))
    .on("GET", "/api/v1/webhooks/:id/deliveries", ({ query }) =>
      reply({
        deliveries: query.get("status") === "failed" ? [] : deliveries,
        nextCursor: null,
        maxAttempts: 31,
      }),
    )
    .on("PATCH", "/api/v1/webhooks/:id", () => {
      current = { ...current, enabled: true, disabledReason: null, failingSince: null };
      return reply(current);
    })
    .on("DELETE", "/api/v1/webhooks/:id", (_request, { id }) => reply({ status: "deleted", id }))
    .on("POST", "/api/v1/webhooks/:id/test", () => reply({ deliveryId: "whd_test" }))
    .on("POST", "/api/v1/webhooks/:id/deliveries/retry-failed", () => reply({ queued: 3 }))
    .on("POST", "/api/v1/webhooks/:id/rotate-secret", () =>
      reply({ secret: SIGNING_SECRET, previousSecretExpiresAt: new Date("2026-12-09T10:00:00Z") }),
    );
}

async function log() {
  return within(await screen.findByRole("table", { name: "Deliveries" }));
}

describe("Webhook page", () => {
  test("lists the deliveries with their answers, attempts and links", async () => {
    fakeEndpoint(webhookDetail({ events: ["video.ready"] }), [
      webhookDelivery({
        status: "pending",
        attemptCount: 9,
        lastResponseCode: 500,
        nextAttemptAt: new Date("2030-01-01T10:00:00Z"),
        deliveredAt: null,
      }),
    ]);
    await renderInApp(<Page />, { paths: PATHS });

    const row = within((await log()).getByRole("row", { name: /Tide talk/ }));
    expect(row.getByText("Pending")).toBeVisible();
    expect(row.getByText("500")).toBeVisible();
    expect(row.getByText(/^Next attempt/)).toBeVisible();
    expect(row.getByText("9 of 31")).toBeVisible();
    expect(row.getByRole("link")).toHaveAttribute("href", "/developers/webhooks/wh_prod/deliveries/whd_1");
    expect(screen.getByRole("heading", { level: 1, name: "example.com/hooks/vidcastx" })).toBeVisible();
    expect(screen.getByLabelText("Endpoint URL")).toHaveValue("https://example.com/hooks/vidcastx");
  });

  test("says since when deliveries fail and resends what never arrived", async () => {
    const api = fakeEndpoint(
      webhookDetail({
        failingSince: new Date("2026-12-06T10:00:00Z"),
        turnsOffAt: new Date("2026-12-11T10:00:00Z"),
        failedEvents: 2,
        lastFailure: { at: new Date("2026-12-08T10:00:00Z"), responseCode: 500, error: null },
      }),
    );
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText(/The server answers with HTTP 500\./)).toBeVisible();
    // Once beside the notice, once under it for a phone.
    const [resend] = screen.getAllByRole("button", { name: "Resend failed" });
    if (!resend) throw new Error("No resend button");
    await user.click(resend);

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/deliveries/retry-failed")).toHaveLength(1);
    });
  });

  test("counts the deliveries waiting for another attempt", async () => {
    fakeEndpoint(webhookDetail({ retrying: 3, lastFailure: { at: new Date(), responseCode: 503, error: null } }));
    await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText("3 deliveries wait for their next attempt")).toBeVisible();
    expect(screen.getByText(/HTTP 503\. Each delivery is tried up to 31 times in 24 hours\./)).toBeVisible();
  });

  test("turns a dead endpoint on again and resends what failed", async () => {
    const api = fakeEndpoint(
      webhookDetail({
        enabled: false,
        disabledReason: "Turned off after 5 days of failing deliveries",
        failedEvents: 3,
      }),
    );
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText("Turned off after 5 days of failing deliveries")).toBeVisible();
    expect(screen.getByRole("button", { name: "Send test event" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Turn on" }));
    const dialog = await screen.findByRole("dialog", { name: "Turn this endpoint on?" });
    expect(within(dialog).getByRole("checkbox", { name: /Resend the 3 events that failed/ })).toBeChecked();
    await user.click(within(dialog).getByRole("button", { name: "Turn on" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/deliveries/retry-failed")).toHaveLength(1);
    });
    expect(api.requestsTo("PATCH", "/api/v1/webhooks/wh_prod").map((request) => request.body)).toEqual([
      { enabled: true },
    ]);
  });

  test("offers a test event while nothing was sent yet", async () => {
    const api = fakeEndpoint(webhookDetail({ lastDeliveryAt: null }), []);
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    expect(await screen.findByText("Nothing sent yet")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Send test event" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/test")).toHaveLength(1);
    });
  });

  test("filters the log by status and clears a filter nothing matches", async () => {
    const api = fakeEndpoint(webhookDetail());
    const { user } = await renderInApp(<Page />, { paths: PATHS });
    await log();

    await user.click(screen.getByRole("button", { name: "Status: All statuses" }));
    await user.click(await screen.findByRole("menuitemradio", { name: /^Failed/ }));
    await user.keyboard("{Escape}");

    expect(await screen.findByText("No failed deliveries")).toBeVisible();
    expect(api.requestsTo("GET", "/api/v1/webhooks/wh_prod/deliveries").at(-1)?.query.get("status")).toBe("failed");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect((await log()).getByRole("row", { name: /Tide talk/ })).toBeVisible();
  });

  test("keeps the phone's combined filter menu open for a second choice", async () => {
    fakeEndpoint(webhookDetail());
    const { user } = await renderInApp(<Page />, { paths: PATHS });
    await log();

    await user.click(screen.getByRole("button", { name: "Filter deliveries" }));
    await user.click(await screen.findByRole("menuitemradio", { name: /^Failed/ }));

    expect(screen.getByRole("menuitemradio", { name: "All events" })).toBeVisible();
  });

  test("loads older deliveries a page at a time", async () => {
    const api = fakeEndpoint(webhookDetail());
    api.on("GET", "/api/v1/webhooks/:id/deliveries", ({ query }) => {
      const older = query.get("cursor") === "next";
      return reply({
        deliveries: [webhookDelivery(older ? { id: "whd_old", eventType: "video.failed" } : {})],
        nextCursor: older ? null : "next",
        maxAttempts: 31,
      });
    });
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "Load more" }));

    expect(await (await log()).findByText("video.failed")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  test("shows the secret of an endpoint just added, once", async () => {
    keepNewSecret("wh_prod", SIGNING_SECRET);
    fakeEndpoint(webhookDetail());
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    const reveal = await screen.findByRole("alertdialog", { name: "Your signing secret" });
    expect(within(reveal).getByLabelText("Signing secret")).toHaveValue(SIGNING_SECRET);
    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));

    expect(peekNewSecret("wh_prod")).toBeNull();
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
  });

  test("rotates the secret, keeping the old one for a day unless told otherwise", async () => {
    const api = fakeEndpoint(webhookDetail());
    const { user } = await renderInApp(<Page />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Rotate secret" }));
    const dialog = await screen.findByRole("dialog", { name: "Rotate the signing secret?" });
    await user.click(within(dialog).getByRole("button", { name: "Rotate secret" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your new signing secret" });
    expect(within(reveal).getByLabelText("Signing secret")).toHaveValue(SIGNING_SECRET);
    expect(within(reveal).getByText(/The old one works until/)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/rotate-secret").map((request) => request.body)).toEqual([
      { expiresInSeconds: 86_400 },
    ]);
  });

  test("deletes the endpoint and goes back to the list without reading it again", async () => {
    const api = fakeEndpoint(webhookDetail());
    const { user, router } = await renderInApp(<Page />, { paths: PATHS });

    await user.click(await screen.findByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Delete this webhook?" });
    const reads = api.requestsTo("GET", "/api/v1/webhooks/wh_prod").length;
    await user.click(within(confirm).getByRole("button", { name: "Delete webhook" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/developers/webhooks");
    });
    expect(api.requestsTo("GET", "/api/v1/webhooks/wh_prod")).toHaveLength(reads);
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const api = fakeEndpoint(webhookDetail());
    await renderInApp(<Page />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
