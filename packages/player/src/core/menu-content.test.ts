import { describe, expect, it } from "vitest";

import type { MenuContent } from "./menu-content";
import { viewSignature } from "./menu-content";

const speed = {
  key: "speed" as const,
  label: "Speed",
  value: "Normal",
  options: [
    { value: "1", label: "Normal", checked: true },
    { value: "2", label: "2×", checked: false },
  ],
};

const content: MenuContent = {
  settings: [speed],
  chapters: [
    { text: "Intro", startTime: 0 },
    { text: "Costs", startTime: 60 },
  ],
  chapter: 0,
  links: ["Copy link", "Copy link at 1:23"],
  action: "Report this video",
};

describe("viewSignature", () => {
  it("leaves a setting's page and the chapters alone while the host's rows change", () => {
    const later = { ...content, links: ["Copy link", "Copy link at 1:24"] };
    expect(viewSignature("speed", later)).toBe(viewSignature("speed", content));
    expect(viewSignature("chapters", later)).toBe(viewSignature("chapters", content));
    expect(viewSignature("settings", later)).not.toBe(viewSignature("settings", content));
  });

  it("leaves the settings alone while the chapter changes", () => {
    const later = { ...content, chapter: 1 };
    expect(viewSignature("settings", later)).toBe(viewSignature("settings", content));
    expect(viewSignature("chapters", later)).not.toBe(viewSignature("chapters", content));
  });

  it("follows another choice on the setting's page and on the settings", () => {
    const faster = { ...speed, value: "2×", options: speed.options.map((o) => ({ ...o, checked: o.value === "2" })) };
    const later = { ...content, settings: [faster] };
    expect(viewSignature("speed", later)).not.toBe(viewSignature("speed", content));
    expect(viewSignature("settings", later)).not.toBe(viewSignature("settings", content));
  });
});
