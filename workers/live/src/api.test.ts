import { describe, expect, it, vi } from "vitest";

import { MachineApiError } from "@vidcastx/m2m";

import { createLiveApi } from "./api";

function clientAnswering(answer: () => Promise<unknown>) {
  return { request: vi.fn<(endpoint: string, options?: RequestInit) => Promise<unknown>>(answer) };
}

describe("createLiveApi", () => {
  it("posts the active report for the session", async () => {
    const client = clientAnswering(() => Promise.resolve({ success: true }));

    expect(await createLiveApi(client).markActive("lss_1")).toBe("active");
    expect(client.request).toHaveBeenCalledWith("/api/internal/live/sessions/lss_1/active", { method: "POST" });
  });

  it("reads a 409 as a conflict rather than a failure", async () => {
    const client = clientAnswering(() => Promise.reject(new MachineApiError("/x", 409, "ended")));

    expect(await createLiveApi(client).markActive("lss_1")).toBe("conflict");
  });

  it("lets every other failure through", async () => {
    const client = clientAnswering(() => Promise.reject(new MachineApiError("/x", 500, "boom")));

    await expect(createLiveApi(client).markActive("lss_1")).rejects.toThrow("500 boom");
  });

  it("posts the errored report with its reason, cut to what the API accepts", async () => {
    const client = clientAnswering(() => Promise.resolve({ success: true }));

    await createLiveApi(client).markErrored("lss_1", "x".repeat(1500));

    expect(client.request).toHaveBeenCalledWith("/api/internal/live/sessions/lss_1/errored", {
      method: "POST",
      body: JSON.stringify({ reason: "x".repeat(1000) }),
    });
  });
});
