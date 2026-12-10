import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import type { WatermarkPosition } from "@vidcastx/queue/types";

import { prepareWatermark, watermarkFilter, watermarkFont, watermarkFontSize } from "./watermark";

const V1080 = { name: "1080p", height: 1080, fps: 30, bitrate: 5000 };
const V240 = { name: "240p", height: 240, fps: 30, bitrate: 400 };

/** The `key=value` options of a drawtext filter. */
function options(filter: string): Map<string, string> {
  expect(filter.startsWith("drawtext=")).toBe(true);
  return new Map(
    filter
      .slice("drawtext=".length)
      .split(":")
      .map((pair) => {
        const [key = "", ...rest] = pair.split("=");
        return [key, rest.join("=")] as const;
      }),
  );
}

/** Where a 1080p rendition's watermark goes: its x and y. */
function placedAt(position: WatermarkPosition) {
  const filter = options(watermarkFilter({ position, opacity: 60 }, V1080, "/w.txt"));
  return [filter.get("x"), filter.get("y")];
}

/** The drawtext alpha for an opacity percentage. */
function alphaFor(opacity: number) {
  return options(watermarkFilter({ position: "center", opacity }, V1080, "/w.txt")).get("alpha");
}

describe("watermarkFilter (MKT-37)", () => {
  it("reads the text from a file with expansion off, so nothing in it is parsed", () => {
    const filter = options(watermarkFilter({ position: "bottom-right", opacity: 60 }, V1080, "/tmp/job/watermark.txt"));
    expect(filter.get("textfile")).toBe("/tmp/job/watermark.txt");
    expect(filter.get("expansion")).toBe("none");
    expect(filter.has("text")).toBe(false);
    expect(filter.has("fontfile")).toBe(false);
  });

  it("sizes the text by the rendition's short side, with a floor for small ones", () => {
    expect(watermarkFontSize(V1080)).toBe(49);
    expect(watermarkFontSize(V240)).toBe(12);
    expect(options(watermarkFilter({ position: "center", opacity: 60 }, V1080, "/w.txt")).get("fontsize")).toBe("49");
  });

  it("places it in each corner, a margin from the edges, or in the middle", () => {
    expect(placedAt("top-left")).toEqual(["39", "39"]);
    expect(placedAt("top-right")).toEqual(["w-tw-39", "39"]);
    expect(placedAt("bottom-left")).toEqual(["39", "h-th-39"]);
    expect(placedAt("bottom-right")).toEqual(["w-tw-39", "h-th-39"]);
    expect(placedAt("center")).toEqual(["(w-tw)/2", "(h-th)/2"]);
  });

  it("turns the opacity percentage into an alpha, kept between 0.10 and 1", () => {
    expect(alphaFor(60)).toBe("0.60");
    expect(alphaFor(0)).toBe("0.10");
    expect(alphaFor(250)).toBe("1.00");
  });

  it("uses a font file when one is given and refuses paths the filter syntax would read", () => {
    const filter = options(watermarkFilter({ position: "center", opacity: 60 }, V1080, "/w.txt", "/fonts/Sans.ttf"));
    expect(filter.get("fontfile")).toBe("/fonts/Sans.ttf");
    expect(() => watermarkFilter({ position: "center", opacity: 60 }, V1080, "/tmp/a:b.txt")).toThrow(/characters/);
    expect(() => watermarkFilter({ position: "center", opacity: 60 }, V1080, "/tmp/it's.txt")).toThrow(/characters/);
  });
});

describe("watermarkFont", () => {
  it("takes the first font present, or none", () => {
    expect(watermarkFont(["/no/such/font.ttf"])).toBeUndefined();
    expect(watermarkFont(["/no/such/font.ttf", import.meta.filename])).toBe(import.meta.filename);
  });
});

describe("prepareWatermark", () => {
  it("writes the text verbatim next to the job and points every rendition's filter at it", async () => {
    const workspace = await mkdtemp(path.join(tmpdir(), "vidcastx-watermark-"));
    try {
      const text = "Confidential: %{pts} 50% 'draft'";
      const filterFor = await prepareWatermark({ text, position: "top-left", opacity: 40 }, workspace);
      const textFile = path.join(workspace, "watermark.txt");
      expect(await readFile(textFile, "utf8")).toBe(text);
      expect(options(filterFor(V240)).get("textfile")).toBe(textFile);
      expect(options(filterFor(V240)).get("fontsize")).toBe("12");
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });
});
