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

describe("createLiveApi simulcast", () => {
  it("reads the session's targets", async () => {
    const targets = {
      ended: false,
      targets: [{ id: "sct_1", publishUrl: "rtmp://example.com/live/key-1", streamKey: "key-1" }],
    };
    const client = clientAnswering(() => Promise.resolve(targets));

    // An API from before KNOWN-05 sends no `reconnects`: it counts as 0.
    expect(await createLiveApi(client).simulcastTargets("lss_1")).toEqual({
      ended: false,
      targets: [{ ...targets.targets[0], reconnects: 0 }],
    });
    expect(client.request).toHaveBeenCalledWith("/api/internal/live/sessions/lss_1/simulcast-targets");
  });

  it("refuses an answer that is not a target list", async () => {
    const client = clientAnswering(() => Promise.resolve({ targets: "nope" }));

    await expect(createLiveApi(client).simulcastTargets("lss_1")).rejects.toThrow();
  });

  it("posts a target's status, with the error cut to what the API accepts", async () => {
    const client = clientAnswering(() => Promise.resolve({ success: true }));
    const api = createLiveApi(client);

    expect(await api.reportSimulcastTarget("lss_1", "sct_1", "live")).toBe("recorded");
    await api.reportSimulcastTarget("lss_1", "sct_1", "retrying", "e".repeat(1500));

    expect(client.request).toHaveBeenNthCalledWith(
      1,
      "/api/internal/live/sessions/lss_1/simulcast-targets/sct_1/status",
      {
        method: "POST",
        body: JSON.stringify({ status: "live" }),
      },
    );
    expect(client.request).toHaveBeenNthCalledWith(
      2,
      "/api/internal/live/sessions/lss_1/simulcast-targets/sct_1/status",
      {
        method: "POST",
        body: JSON.stringify({ status: "retrying", error: "e".repeat(1000) }),
      },
    );
  });

  it("reads a 409 on a status report as the session having ended", async () => {
    const client = clientAnswering(() => Promise.reject(new MachineApiError("/x", 409, "ended")));

    expect(await createLiveApi(client).reportSimulcastTarget("lss_1", "sct_1", "live")).toBe("conflict");
  });
});
