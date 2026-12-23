// @vitest-environment jsdom
import { QueryClient } from "@tanstack/react-query";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { useRetryFailedDeliveries, useRotateWebhookSecret } from "#app/features/developers/api/webhook-mutations";
import {
  DELIVERY_PAGE,
  deliveryListQueryOptions,
  deliveryQueryOptions,
  webhookQueryOptions,
} from "#app/features/developers/api/webhook-queries";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const ENDPOINT = "/api/v1/webhooks/:id";

describe("webhook queries", () => {
  test("read an endpoint, one delivery, and the filtered log a page at a time", async () => {
    const api = installFakeApi()
      .on("GET", ENDPOINT, reply({ id: "wh_1", failedEvents: 3 }))
      .on("GET", `${ENDPOINT}/deliveries/:deliveryId`, reply({ id: "whd_1", status: "succeeded" }))
      .on("GET", `${ENDPOINT}/deliveries`, (request) =>
        reply({ deliveries: [], maxAttempts: 31, nextCursor: request.query.has("cursor") ? null : "next" }),
      );
    const client = new QueryClient();

    expect(await client.query(webhookQueryOptions("org_1", "wh_1"))).toMatchObject({ failedEvents: 3 });
    expect(await client.query(deliveryQueryOptions("org_1", "wh_1", "whd_1"))).toMatchObject({ id: "whd_1" });
    const log = deliveryListQueryOptions("org_1", "wh_1", { status: "failed" });
    expect((await client.infiniteQuery({ ...log, pages: 2 })).pages).toHaveLength(2);

    const [first, second] = api.requestsTo("GET", `${ENDPOINT}/deliveries`);
    expect(Object.fromEntries(first?.query ?? [])).toEqual({ status: "failed", limit: String(DELIVERY_PAGE) });
    expect(second?.query.get("cursor")).toBe("next");
  });
});

function Actions() {
  const rotate = useRotateWebhookSecret();
  const retry = useRetryFailedDeliveries("wh_1");
  return (
    <>
      <button
        type="button"
        onClick={() => {
          rotate.mutate({ webhookId: "wh_1", expiresInSeconds: 0 });
        }}
      >
        Rotate
      </button>
      <button
        type="button"
        onClick={() => {
          rotate.mutate({ webhookId: "wh_1", expiresInSeconds: 86_400 });
        }}
      >
        Rotate with a day
      </button>
      <button
        type="button"
        onClick={() => {
          retry.mutate();
        }}
      >
        Resend
      </button>
    </>
  );
}

describe("webhook actions", () => {
  test("rotate the secret with or without an overlap, and resend what failed", async () => {
    const api = installFakeApi()
      .on("POST", `${ENDPOINT}/rotate-secret`, reply({ secret: "whsec_new", previousSecretExpiresAt: null }))
      .on("POST", `${ENDPOINT}/deliveries/retry-failed`, reply({ queued: 2 }));
    const { user } = await renderInApp(<Actions />);

    await user.click(screen.getByRole("button", { name: "Rotate" }));
    await user.click(screen.getByRole("button", { name: "Rotate with a day" }));
    await user.click(screen.getByRole("button", { name: "Resend" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${ENDPOINT}/rotate-secret`).map((request) => request.body)).toEqual([
        { expiresInSeconds: 0 },
        { expiresInSeconds: 86_400 },
      ]);
      expect(api.requestsTo("POST", `${ENDPOINT}/deliveries/retry-failed`)).toHaveLength(1);
    });
  });
});
