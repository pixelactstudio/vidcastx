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

  it("posts the recording report, cutting a failure's reason to what the API accepts", async () => {
    const client = clientAnswering(() => Promise.resolve({ success: true }));
    const api = createLiveApi(client);

    expect(await api.reportRecording("lss_1", "vid_1", { outcome: "uploaded" })).toBe("reported");
    await api.reportRecording("lss_1", "vid_1", { outcome: "failed", reason: "y".repeat(1500) });

    expect(client.request).toHaveBeenNthCalledWith(1, "/api/internal/live/sessions/lss_1/recording", {
      method: "POST",
      body: JSON.stringify({ videoId: "vid_1", outcome: "uploaded" }),
    });
    expect(client.request).toHaveBeenNthCalledWith(2, "/api/internal/live/sessions/lss_1/recording", {
      method: "POST",
      body: JSON.stringify({ videoId: "vid_1", outcome: "failed", reason: "y".repeat(1000) }),
    });
  });

  it("reads a 404 or 409 on the recording report as a recording the API no longer expects", async () => {
    for (const status of [404, 409]) {
      const client = clientAnswering(() => Promise.reject(new MachineApiError("/x", status, "gone")));
      expect(await createLiveApi(client).reportRecording("lss_1", "vid_1", { outcome: "uploaded" })).toBe("gone");
    }
    const failing = clientAnswering(() => Promise.reject(new MachineApiError("/x", 503, "down")));
    await expect(createLiveApi(failing).reportRecording("lss_1", "vid_1", { outcome: "uploaded" })).rejects.toThrow(
      "503",
    );
  });
});
