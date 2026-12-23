// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { Toaster } from "@vidcastx/ui/components/sonner";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import { DeliveryPage } from "#app/features/developers/components/delivery-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";
import { webhookDelivery, webhookDetail } from "#app/test/webhook-fixtures";

const PATHS = [
  "/developers/webhooks",
  "/developers/webhooks/$webhookId",
  "/developers/webhooks/$webhookId/deliveries/$deliveryId",
  "/videos/$videoId",
];

function fakeDelivery(delivery: WebhookDelivery) {
  return installFakeApi()
    .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
    .on("GET", "/api/v1/webhooks/:id", () => reply(webhookDetail()))
    .on("GET", "/api/v1/webhooks/:id/deliveries/:deliveryId", () => reply(delivery))
    .on("POST", "/api/v1/webhooks/:id/deliveries/:deliveryId/retry", () => reply({ deliveryId: "whd_2" }));
}

async function render(delivery: WebhookDelivery) {
  const api = fakeDelivery(delivery);
  const view = await renderInApp(
    <>
      <DeliveryPage webhookId="wh_prod" deliveryId="whd_1" />
      <Toaster />
    </>,
    { paths: PATHS },
  );
  await screen.findByRole("heading", { level: 1, name: delivery.eventType });
  return { api, ...view };
}

describe("Delivery page", () => {
  test("says what happened so far and when it is tried again", async () => {
    await render(
      webhookDelivery({
        status: "pending",
        attemptCount: 9,
        lastResponseCode: 500,
        lastResponseBody: '{"error":"no space left"}',
        nextAttemptAt: new Date(Date.now() + 60_000),
        deliveredAt: null,
      }),
    );

    expect(screen.getByText("A video finished processing and can be played.")).toBeVisible();
    expect(screen.getByText("9 attempts, none delivered")).toBeVisible();
    expect(screen.getByText("The last one got HTTP 500.")).toBeVisible();
    expect(screen.getByText("HTTP 500")).toBeVisible();
    expect(screen.getByText("Not yet")).toBeVisible();
    expect(screen.getByRole("link", { name: "Tide talk" })).toHaveAttribute("href", "/videos/vid_1");
    expect(screen.queryByRole("button", { name: "Resend" })).not.toBeInTheDocument();
  });

  test("resends a delivery that gave up", async () => {
    const { api, user } = await render(
      webhookDelivery({ status: "failed", attemptCount: 31, lastResponseCode: 500, deliveredAt: null }),
    );

    expect(screen.getByText("31 attempts in 24 hours, none delivered")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Resend" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/deliveries/whd_1/retry")).toHaveLength(1);
    });
    expect(await screen.findByRole("button", { name: "Open it" })).toBeInTheDocument();
  });

  test("shows a long payload's start until asked for all of it", async () => {
    const data = Object.fromEntries(Array.from({ length: 30 }, (_, index) => [`field${String(index)}`, index]));
    const { user } = await render(webhookDelivery({ payload: { id: "evt_1", data } }));

    expect(screen.getByText("The answer had no body.")).toBeVisible();
    const more = screen.getByRole("button", { name: /^Show all \d+ lines$/ });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await user.click(more);
    expect(screen.getByRole("button", { name: "Show less" })).toHaveAttribute("aria-expanded", "true");
  });

  test("says how long the log keeps a delivery it no longer has", async () => {
    installFakeApi()
      .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
      .on("GET", "/api/v1/webhooks/:id", () => reply(webhookDetail()))
      .on("GET", "/api/v1/webhooks/:id/deliveries/:deliveryId", failure(404, "Delivery not found"));
    await renderInApp(<DeliveryPage webhookId="wh_prod" deliveryId="whd_gone" />, { paths: PATHS });

    expect(await screen.findByText("This delivery is not in the log")).toBeVisible();
    expect(screen.getByText("Deliveries are kept for 30 days.")).toBeVisible();
  });
});
