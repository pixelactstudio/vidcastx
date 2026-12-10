import { describe, expect, it } from "vitest";

import { firstName, setupSteps } from "./checklist";

describe("setupSteps", () => {
  it("marks each step done from what the organization already has", () => {
    expect(setupSteps({ videos: 3, apiKeys: 0, webhooks: 1, members: 1, liveStreams: 2, systemIssues: null })).toEqual([
      { id: "upload", done: true },
      { id: "api-key", done: false },
      { id: "webhook", done: true },
      { id: "invite", done: false },
      { id: "live", done: true },
    ]);
  });

  it("counts a teammate only beyond the first member", () => {
    expect(setupSteps({ videos: null, apiKeys: null, webhooks: null, members: 2, liveStreams: null, systemIssues: null })).toEqual([
      { id: "invite", done: true },
    ]);
  });

  it("leaves out steps it knows nothing about", () => {
    expect(setupSteps({ videos: 0, apiKeys: null, webhooks: null, members: null, liveStreams: null, systemIssues: null })).toEqual([
      { id: "upload", done: false },
    ]);
  });
});

describe("setupSteps: the server's status (WEB-32)", () => {
  it("puts the server check first for an owner, done once nothing needs action", () => {
    const facts = { videos: null, apiKeys: null, webhooks: null, members: null, liveStreams: null };
    expect(setupSteps({ ...facts, systemIssues: 2 })).toEqual([{ id: "system", done: false }]);
    expect(setupSteps({ ...facts, systemIssues: 0 })).toEqual([{ id: "system", done: true }]);
  });
});

describe("firstName", () => {
  it("takes the first word", () => {
    expect(firstName("  Maya Chen ")).toBe("Maya");
  });

  it("keeps a single name and an empty one", () => {
    expect(firstName("Ada")).toBe("Ada");
    expect(firstName("")).toBe("");
  });
});
