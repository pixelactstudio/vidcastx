// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import type { WebhookEndpoint } from "#app/features/developers/constants/webhook-events";
import type { FakeApi } from "#app/test/fake-api";
import { WebhooksPage } from "#app/features/developers/components/webhooks-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const SECRET = "whsec_9f8e7d6c5b4a39281706f5e4d3c2b1a0";

function endpoint(overrides: Partial<WebhookEndpoint> = {}): WebhookEndpoint {
  return {
    id: "wh_prod",
    url: "https://example.com/hooks/vidcastx",
    description: "Production",
    enabled: true,
    events: [],
    consecutiveFailures: 0,
    failingSince: null,
    disabledReason: null,
    successRate24h: null,
    retrying: 0,
    lastDeliveryAt: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    updatedAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

function delivery(overrides: Partial<WebhookDelivery> = {}): WebhookDelivery {
  return {
    id: "dlv_1",
    eventId: "evt_1",
    eventType: "video.ready",
    status: "succeeded",
    attemptCount: 1,
    lastResponseCode: 200,
    lastResponseBody: null,
    lastError: null,
    nextAttemptAt: null,
    finalAttemptAt: null,
    subject: null,
    durationMs: null,
    deliveredAt: new Date("2026-12-08T09:00:00Z"),
    createdAt: new Date("2026-12-08T09:00:00Z"),
    payload: {},
    ...overrides,
  };
}

const CreateBodySchema = z.object({ url: z.string(), events: z.array(z.string()) });

/** The card of the endpoint with this URL. */
function cardOf(url: string) {
  const card = screen.getByTitle(url).closest<HTMLElement>("[data-slot='card']");
  if (!card) throw new Error(`No card shows ${url}`);
  return within(card);
}

/** A fake API whose endpoints and delivery log change as the page edits them, like the real one. */
function fakeWebhookServer(initial: WebhookEndpoint[], initialDeliveries: WebhookDelivery[] = []) {
  const webhooks = [...initial];
  const deliveries = [...initialDeliveries];
  const api: FakeApi = installFakeApi()
    .on("GET", "/api/v1/webhooks", () => reply({ webhooks }))
    .on("POST", "/api/v1/webhooks", ({ body }) => {
      const { url, events } = CreateBodySchema.parse(body);
      const created = endpoint({ id: "wh_new", url, events });
      webhooks.push(created);
      return reply({ ...created, secret: SECRET });
    })
    .on("DELETE", "/api/v1/webhooks/:id", (_request, { id }) => {
      const index = webhooks.findIndex((hook) => hook.id === id);
      if (index === -1) return failure(404, "Webhook not found");
      webhooks.splice(index, 1);
      return reply({ status: "deleted", id });
    })
    .on("GET", "/api/v1/webhooks/:id/deliveries", () => reply({ deliveries, nextCursor: null, maxAttempts: 31 }))
    .on("PATCH", "/api/v1/webhooks/:id", ({ body }, { id }) => {
      const index = webhooks.findIndex((hook) => hook.id === id);
      const hook = webhooks[index];
      if (!hook) return failure(404, "Webhook not found");
      webhooks[index] = { ...hook, ...z.object({ enabled: z.boolean() }).parse(body) };
      return reply(webhooks[index]);
    })
    .on("POST", "/api/v1/webhooks/:id/deliveries/:deliveryId/retry", (_request, { deliveryId }) => {
      const source = deliveries.find((item) => item.id === deliveryId);
      if (!source) return failure(404, "Delivery not found");
      deliveries.unshift({ ...source, id: "dlv_resent", status: "pending", attemptCount: 0, lastResponseCode: null });
      return reply({ deliveryId: "dlv_resent" });
    })
    .on("POST", "/api/v1/webhooks/:id/test", () => {
      deliveries.unshift(
        delivery({
          id: "dlv_test",
          eventType: "video.ready",
          status: "pending",
          attemptCount: 0,
          lastResponseCode: null,
        }),
      );
      return reply({ deliveryId: "dlv_test" });
    });
  return { api, webhooks, deliveries };
}

describe("Webhooks page", () => {
  test("lists endpoints with their state and the events they receive", async () => {
    fakeWebhookServer([
      endpoint(),
      endpoint({
        id: "wh_slack",
        url: "https://hooks.example.com/slack",
        description: null,
        enabled: false,
        events: ["video.failed", "video.deleted"],
      }),
    ]);
    await renderInApp(<WebhooksPage />);

    await screen.findByTitle("https://example.com/hooks/vidcastx");
    const card = cardOf("https://example.com/hooks/vidcastx");
    expect(card.getByText("Production")).toBeVisible();
    expect(card.getByRole("switch")).toBeChecked();
    expect(card.getByText("All events")).toBeVisible();

    const slack = cardOf("https://hooks.example.com/slack");
    expect(slack.getByText("Disabled")).toBeVisible();
    expect(slack.getByRole("switch")).not.toBeChecked();
    expect(slack.getByText("video.failed")).toBeVisible();
    expect(slack.getByText("video.deleted")).toBeVisible();
    expect(slack.queryByText("All events")).not.toBeInTheDocument();
  });

  test("creates an endpoint for chosen events and shows the signing secret once", async () => {
    const { api } = fakeWebhookServer([]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByText("No webhooks yet");

    await user.click(screen.getByRole("button", { name: "Add webhook" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a webhook" });
    await user.type(within(dialog).getByLabelText("Endpoint URL"), "https://api.example.org/vidcastx");
    await user.click(within(dialog).getByRole("radio", { name: "Only send selected events" }));
    await user.click(within(dialog).getByRole("checkbox", { name: /video\.processing/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /video\.ready/ }));
    await user.click(within(dialog).getByRole("checkbox", { name: /video\.deleted/ }));
    await user.click(within(dialog).getByRole("button", { name: "Add webhook" }));

    const reveal = await screen.findByRole("alertdialog", { name: "Your signing secret" });
    expect(within(reveal).getByLabelText("Signing secret")).toHaveValue(SECRET);
    expect(api.requestsTo("POST", "/api/v1/webhooks").map((request) => request.body)).toEqual([
      {
        url: "https://api.example.org/vidcastx",
        description: null,
        enabled: true,
        events: ["video.processing", "video.ready", "video.deleted"],
      },
    ]);

    await user.click(within(reveal).getByRole("button", { name: "I have saved it" }));
    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(document.body).not.toHaveTextContent(SECRET);
    expect(await screen.findByTitle("https://api.example.org/vidcastx")).toBeVisible();
  });

  test("subscribes to every event unless the list is narrowed", async () => {
    const { api } = fakeWebhookServer([]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByText("No webhooks yet");

    await user.click(screen.getByRole("button", { name: "Add webhook" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Endpoint URL"), "https://api.example.org/vidcastx");
    expect(within(dialog).getByText(/Every event is sent/)).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Add webhook" }));

    await screen.findByRole("alertdialog", { name: "Your signing secret" });
    expect(api.requestsTo("POST", "/api/v1/webhooks").map((request) => request.body)).toEqual([
      { url: "https://api.example.org/vidcastx", description: null, enabled: true, events: [] },
    ]);
  });

  test("rejects a URL that is not http(s) before asking the API", async () => {
    const { api } = fakeWebhookServer([]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByText("No webhooks yet");

    await user.click(screen.getByRole("button", { name: "Add webhook" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Endpoint URL"), "ftp://example.com/hook");
    await user.click(within(dialog).getByRole("button", { name: "Add webhook" }));

    expect(await within(dialog).findByText("Enter a full URL starting with https://")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks")).toHaveLength(0);
  });

  test("insists on at least one event when sending only selected events", async () => {
    const { api } = fakeWebhookServer([]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByText("No webhooks yet");

    await user.click(screen.getByRole("button", { name: "Add webhook" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Endpoint URL"), "https://api.example.org/vidcastx");
    await user.click(within(dialog).getByRole("radio", { name: "Only send selected events" }));
    await user.click(within(dialog).getByRole("button", { name: "Add webhook" }));

    expect(await within(dialog).findByText("Pick at least one event, or receive every event")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks")).toHaveLength(0);
  });

  test("sends a test event and shows it in the delivery log", async () => {
    const { api } = fakeWebhookServer(
      [endpoint()],
      [
        delivery({
          id: "dlv_old",
          eventType: "video.failed",
          status: "failed",
          attemptCount: 3,
          lastResponseCode: null,
          lastError: "Connection refused",
        }),
      ],
    );
    const { user } = await renderInApp(<WebhooksPage />);
    const log = within(await screen.findByRole("region", { name: "Deliveries" }));
    const failed = within(await log.findByRole("row", { name: /video\.failed/ }));
    expect(failed.getByText("Failed")).toBeVisible();
    expect(log.getByText("Connection refused")).toBeVisible();

    await user.click(log.getByRole("button", { name: "Send test event" }));

    const queued = within(await log.findByRole("row", { name: /video\.ready/ }));
    expect(queued.getByText("Pending")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/test")).toHaveLength(1);
  });

  test("shows what the chosen delivery sent: its event ID, attempts, answer and JSON body", async () => {
    fakeWebhookServer(
      [endpoint()],
      [
        delivery({ id: "dlv_new", eventId: "evt_new" }),
        delivery({
          id: "dlv_ready",
          eventId: "evt_ready",
          eventType: "video.created",
          durationMs: 182,
          payload: { type: "video.created", data: { id: "vid_1" } },
        }),
      ],
    );
    const { user } = await renderInApp(<WebhooksPage />);

    // The newest delivery is open until another is chosen.
    const details = await screen.findByRole("region", { name: "Delivery details" });
    expect(within(details).getByText("evt_new")).toBeVisible();
    await user.click(screen.getByRole("row", { name: /evt_ready/ }));

    expect(within(details).getByText("evt_ready")).toBeVisible();
    expect(within(details).getByText("200 OK · 182 ms")).toBeVisible();
    expect(details).toHaveTextContent('"id": "vid_1"');
    expect(within(details).getByRole("button", { name: "Copy payload" })).toBeVisible();
  });

  test("resends a failed delivery and shows the receiver's response", async () => {
    const { api } = fakeWebhookServer(
      [endpoint()],
      [
        delivery({
          id: "dlv_failed",
          status: "failed",
          attemptCount: 31,
          lastResponseCode: 500,
          lastResponseBody: "upstream exploded",
          lastError: "Endpoint responded with HTTP 500",
          deliveredAt: null,
        }),
      ],
    );
    const { user } = await renderInApp(<WebhooksPage />);
    const details = within(await screen.findByRole("region", { name: "Delivery details" }));

    expect(details.getByText("upstream exploded")).toBeVisible();
    await user.click(details.getByRole("button", { name: "Resend" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks/wh_prod/deliveries/dlv_failed/retry")).toHaveLength(1);
    });
    const log = within(screen.getByRole("region", { name: "Deliveries" }));
    expect(await log.findByRole("row", { name: /Pending/ })).toBeVisible();
  });

  test("filters the delivery log by event and status", async () => {
    const { api } = fakeWebhookServer([endpoint()], [delivery()]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByRole("region", { name: "Delivery details" });

    await user.selectOptions(screen.getByRole("combobox", { name: "Event" }), "video.ready");
    await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "failed");

    await waitFor(() => {
      const query = api.requestsTo("GET", "/api/v1/webhooks/wh_prod/deliveries").at(-1)?.query;
      expect(query?.get("eventType")).toBe("video.ready");
      expect(query?.get("status")).toBe("failed");
    });
  });

  test("shows how much of the last day was delivered, and what is retrying", async () => {
    fakeWebhookServer([
      endpoint({ successRate24h: 0.9945, lastDeliveryAt: new Date() }),
      endpoint({ id: "wh_slack", url: "https://hooks.example.com/slack", successRate24h: 0.5, retrying: 1 }),
    ]);
    await renderInApp(<WebhooksPage />);
    await screen.findByTitle("https://example.com/hooks/vidcastx");

    expect(cardOf("https://example.com/hooks/vidcastx").getByText("99.4% delivered · last 24 h")).toBeVisible();
    expect(cardOf("https://hooks.example.com/slack").getByText("1 failing · retrying")).toBeVisible();
  });

  test("turns an endpoint off from its switch", async () => {
    const { api } = fakeWebhookServer([endpoint()]);
    const { user } = await renderInApp(<WebhooksPage />);

    await user.click(await screen.findByRole("switch", { name: "Enabled: https://example.com/hooks/vidcastx" }));

    expect(await screen.findByText("Disabled")).toBeVisible();
    expect(api.requestsTo("PATCH", "/api/v1/webhooks/wh_prod").map((request) => request.body)).toEqual([
      { enabled: false },
    ]);
  });

  test("shows an endpoint that is failing or was turned off", async () => {
    fakeWebhookServer([
      endpoint({ failingSince: new Date("2026-12-05T10:00:00Z"), consecutiveFailures: 3 }),
      endpoint({
        id: "wh_dead",
        url: "https://dead.example.com/hook",
        enabled: false,
        disabledReason: "Turned off after 5 days of failing deliveries",
      }),
    ]);
    await renderInApp(<WebhooksPage />);
    await screen.findByTitle("https://example.com/hooks/vidcastx");

    expect(cardOf("https://example.com/hooks/vidcastx").getByText(/Failing since/)).toBeVisible();
    expect(cardOf("https://dead.example.com/hook").getByText(/Turned off after 5 days/)).toBeVisible();
  });

  test("shows older deliveries on request, up to what the API returns at once", async () => {
    const page = Array.from({ length: 50 }, (_item, index) =>
      delivery({ id: `dlv_${String(index)}`, eventId: `evt_${String(index)}` }),
    );
    const { api } = fakeWebhookServer([endpoint()], page);
    const { user } = await renderInApp(<WebhooksPage />);
    await user.click(await screen.findByRole("button", { name: "Show older deliveries" }));

    await waitFor(() => {
      const limits = api
        .requestsTo("GET", "/api/v1/webhooks/wh_prod/deliveries")
        .map((request) => request.query.get("limit"));
      expect(limits).toEqual(expect.arrayContaining(["50", "100"]));
    });
    // The log held only those 50, so there is nothing older to ask for.
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Show older deliveries" })).toBeNull();
    });
  });

  test("tells a new endpoint nothing has been delivered yet", async () => {
    fakeWebhookServer([endpoint()], []);
    await renderInApp(<WebhooksPage />);

    expect(await screen.findByText(/Nothing has been sent to this endpoint yet/)).toBeVisible();
  });

  test("deletes an endpoint after confirmation", async () => {
    const { api } = fakeWebhookServer([endpoint()]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByTitle("https://example.com/hooks/vidcastx");

    await user.click(screen.getByRole("button", { name: "Actions for https://example.com/hooks/vidcastx" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Delete this webhook?" });
    await user.click(within(confirm).getByRole("button", { name: "Delete webhook" }));

    expect(await screen.findByText("No webhooks yet")).toBeVisible();
    expect(api.requestsTo("DELETE", "/api/v1/webhooks/wh_prod")).toHaveLength(1);
  });

  test("keeps the endpoint when the delete is cancelled", async () => {
    const { api } = fakeWebhookServer([endpoint()]);
    const { user } = await renderInApp(<WebhooksPage />);
    await screen.findByTitle("https://example.com/hooks/vidcastx");

    await user.click(screen.getByRole("button", { name: "Actions for https://example.com/hooks/vidcastx" }));
    await user.click(await screen.findByRole("menuitem", { name: "Delete" }));
    const confirm = await screen.findByRole("alertdialog", { name: "Delete this webhook?" });
    await user.click(within(confirm).getByRole("button", { name: "Cancel" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    });
    expect(screen.getByTitle("https://example.com/hooks/vidcastx")).toBeVisible();
    expect(api.requestsTo("DELETE", "/api/v1/webhooks/wh_prod")).toHaveLength(0);
  });

  test("shows members a restricted notice and asks the API for nothing", async () => {
    const { api } = fakeWebhookServer([endpoint()]);
    await renderInApp(<WebhooksPage />, { role: "member" });

    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });
});
