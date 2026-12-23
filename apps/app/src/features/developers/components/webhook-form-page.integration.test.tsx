// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { EditWebhookPage, NewWebhookPage } from "#app/features/developers/components/webhook-form-page";
import { forgetNewSecret, peekNewSecret } from "#app/features/developers/utils/new-secret";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";
import { SIGNING_SECRET, webhookDetail, webhookEndpoint } from "#app/test/webhook-fixtures";

const PATHS = ["/developers/webhooks", "/developers/webhooks/$webhookId"];
const URL_TO_ADD = "https://api.example.org/vidcastx";

const CreateBody = z.object({ url: z.string(), events: z.array(z.string()) });

function fakeCreate() {
  return installFakeApi()
    .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
    .on("POST", "/api/v1/webhooks", ({ body }) => {
      const { url, events } = CreateBody.parse(body);
      return reply({ ...webhookEndpoint({ id: "wh_new", url, events }), secret: SIGNING_SECRET });
    });
}

describe("Add a webhook", () => {
  test("creates an endpoint for chosen events and hands the secret to its page", async () => {
    forgetNewSecret();
    const api = fakeCreate();
    const { user, router } = await renderInApp(<NewWebhookPage />, { paths: PATHS });

    await user.type(screen.getByLabelText("Endpoint URL"), URL_TO_ADD);
    await user.click(screen.getByRole("radio", { name: /Selected events/ }));
    await user.click(screen.getByRole("button", { name: /^Videos/ }));
    await user.click(screen.getByRole("checkbox", { name: /video\.ready/ }));
    await user.click(screen.getByRole("checkbox", { name: /video\.deleted/ }));
    expect(screen.getByText("2 of 43 selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/developers/webhooks/wh_new");
    });
    expect(api.requestsTo("POST", "/api/v1/webhooks").map((request) => request.body)).toEqual([
      { url: URL_TO_ADD, description: null, enabled: true, events: ["video.ready", "video.deleted"] },
    ]);
    expect(peekNewSecret("wh_new")).toBe(SIGNING_SECRET);
  });

  test("subscribes to every event unless the list is narrowed", async () => {
    const api = fakeCreate();
    const { user } = await renderInApp(<NewWebhookPage />, { paths: PATHS });

    await user.type(screen.getByLabelText("Endpoint URL"), URL_TO_ADD);
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/webhooks").map((request) => request.body)).toEqual([
        { url: URL_TO_ADD, description: null, enabled: true, events: [] },
      ]);
    });
  });

  test("ticks a whole group with its box and finds events by a word", async () => {
    fakeCreate();
    const { user } = await renderInApp(<NewWebhookPage />, { paths: PATHS });

    await user.click(screen.getByRole("radio", { name: /Selected events/ }));
    await user.click(screen.getByRole("checkbox", { name: "All Direct uploads events" }));
    expect(screen.getByText("5 of 43 selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Clear selection" }));
    expect(screen.getByText("0 of 43 selected")).toBeVisible();

    await user.type(screen.getByRole("searchbox", { name: "Search events" }), "moved to the trash");
    expect(screen.getByRole("checkbox", { name: /video\.trashed/ })).toBeVisible();
    expect(screen.queryByRole("checkbox", { name: /video\.ready/ })).not.toBeInTheDocument();
  });

  test.each([
    ["", "Enter the URL to send events to"],
    ["ftp://example.com/hook", "Enter a full URL starting with https://"],
  ])("rejects the address %j before asking the API", async (address, message) => {
    const api = fakeCreate();
    const { user } = await renderInApp(<NewWebhookPage />, { paths: PATHS });

    if (address) await user.type(screen.getByLabelText("Endpoint URL"), address);
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    expect(await screen.findByText(message)).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks")).toHaveLength(0);
  });

  test("insists on at least one event when sending only selected events", async () => {
    const api = fakeCreate();
    const { user } = await renderInApp(<NewWebhookPage />, { paths: PATHS });

    await user.type(screen.getByLabelText("Endpoint URL"), URL_TO_ADD);
    await user.click(screen.getByRole("radio", { name: /Selected events/ }));
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    expect(await screen.findByText("Pick at least one event, or receive every event")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/webhooks")).toHaveLength(0);
  });

  test("says at the field why the server refused the address, and stays", async () => {
    const api = fakeCreate();
    api.on("POST", "/api/v1/webhooks", failure(400, "URL resolves to a private address"));
    const { user, router } = await renderInApp(<NewWebhookPage />, { paths: PATHS, url: "/" });

    await user.type(screen.getByLabelText("Endpoint URL"), "https://intranet.example.org/hook");
    await user.click(screen.getByRole("button", { name: "Add webhook" }));

    expect(
      await screen.findByText("The address must be public. This one points into a private network."),
    ).toBeVisible();
    expect(router.state.location.pathname).toBe("/");
  });
});

describe("Edit webhook", () => {
  test("saves the changes from the bar and returns to the endpoint", async () => {
    const api = installFakeApi()
      .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
      .on("GET", "/api/v1/webhooks/:id", () => reply(webhookDetail({ events: ["video.ready"] })))
      .on("PATCH", "/api/v1/webhooks/:id", () => reply(webhookEndpoint()));
    const { user, router } = await renderInApp(<EditWebhookPage webhookId="wh_prod" />, { paths: PATHS });

    const description = await screen.findByLabelText("Description (optional)");
    expect(description).toHaveValue("Production");
    // The group with a chosen event is open.
    expect(screen.getByRole("checkbox", { name: /video\.ready/ })).toBeChecked();
    expect(screen.queryByRole("region", { name: "Unsaved changes" })).not.toBeInTheDocument();

    await user.clear(description);
    await user.type(description, "Staging");
    const bar = within(screen.getByRole("region", { name: "Unsaved changes" }));
    await user.click(bar.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/developers/webhooks/wh_prod");
    });
    expect(api.requestsTo("PATCH", "/api/v1/webhooks/wh_prod").map((request) => request.body)).toEqual([
      { url: "https://example.com/hooks/vidcastx", description: "Staging", events: ["video.ready"] },
    ]);
  });

  test("turns the endpoint off or on only when the switch was used", async () => {
    const api = installFakeApi()
      .on("GET", "/api/v1/webhooks", () => reply({ webhooks: [] }))
      .on("GET", "/api/v1/webhooks/:id", () => reply(webhookDetail()))
      .on("PATCH", "/api/v1/webhooks/:id", () => reply(webhookEndpoint()));
    const { user } = await renderInApp(<EditWebhookPage webhookId="wh_prod" />, { paths: PATHS });

    await user.click(await screen.findByRole("switch", { name: "Enabled" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("PATCH", "/api/v1/webhooks/wh_prod").map((request) => request.body)).toEqual([
        expect.objectContaining({ enabled: false }),
      ]);
    });
  });
});
