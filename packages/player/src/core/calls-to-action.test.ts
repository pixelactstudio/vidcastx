import { describe, expect, it } from "vitest";

import type { CallToAction } from "./calls-to-action";
import { endCallToAction, overlayAt, readCallsToAction, safeLink } from "./calls-to-action";

const overlay = (id: string, startSeconds: number, endSeconds: number | null): CallToAction => ({
  id,
  placement: "overlay",
  text: "Read more",
  buttonLabel: "Open",
  url: "https://example.com/",
  startSeconds,
  endSeconds,
});

const end: CallToAction = {
  id: "cta_end",
  placement: "end",
  text: "Thanks for watching",
  buttonLabel: "Subscribe",
  url: "https://example.com/subscribe",
  startSeconds: null,
  endSeconds: null,
};

describe("overlayAt", () => {
  const list = [overlay("a", 5, 15), overlay("b", 10, null), end];

  it("shows nothing before the first overlay starts", () => {
    expect(overlayAt(list, 4.9)).toBeNull();
  });

  it("shows the overlay whose range holds the time", () => {
    expect(overlayAt(list, 5)?.id).toBe("a");
  });

  it("prefers the one that started last when two overlap", () => {
    expect(overlayAt(list, 12)?.id).toBe("b");
  });

  it("keeps an overlay without an end until the video ends", () => {
    expect(overlayAt(list, 9999)?.id).toBe("b");
  });

  it("stops at the end time, which is excluded", () => {
    expect(overlayAt([overlay("a", 5, 15)], 15)).toBeNull();
  });

  it("never shows the end-screen call to action as an overlay", () => {
    expect(overlayAt([end], 100)).toBeNull();
  });
});

describe("endCallToAction", () => {
  it("finds the end-screen one", () => {
    expect(endCallToAction([overlay("a", 1, 2), end])).toBe(end);
    expect(endCallToAction([overlay("a", 1, 2)])).toBeNull();
  });
});

describe("safeLink", () => {
  it("accepts http and https only", () => {
    expect(safeLink("https://example.com/a?b=1")).toBe("https://example.com/a?b=1");
    expect(safeLink("http://example.com")).toBe("http://example.com/");
    expect(safeLink("javascript:alert(1)")).toBeNull();
    expect(safeLink("data:text/html,hi")).toBeNull();
    expect(safeLink("/relative")).toBeNull();
  });
});

describe("readCallsToAction", () => {
  it("is empty for anything but a list", () => {
    expect(readCallsToAction(undefined)).toEqual([]);
    expect(readCallsToAction({})).toEqual([]);
  });
});
