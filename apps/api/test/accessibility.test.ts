import { csvCell, toCsv } from "@server/modules/v1/accessibility/csv";
import { countRows } from "@server/modules/v1/accessibility/service";
import { accessibilitySummary, captionStatus } from "@server/modules/v1/videos/accessibility";
import { describe, expect, it } from "vitest";

describe("caption status", () => {
  it("is none without tracks, auto for unreviewed ones and reviewed once one is", () => {
    expect(captionStatus([])).toBe("none");
    expect(captionStatus([{ forced: false, reviewedAt: null }])).toBe("auto");
    expect(
      captionStatus([
        { forced: false, reviewedAt: null },
        { forced: false, reviewedAt: new Date() },
      ]),
    ).toBe("reviewed");
  });

  it("ignores forced-narrative tracks", () => {
    expect(captionStatus([{ forced: true, reviewedAt: new Date() }])).toBe("none");
  });
});

describe("accessibility summary", () => {
  it("is complete with reviewed captions and a stated audio description", () => {
    const reviewed = [{ forced: false, reviewedAt: new Date() }];
    expect(
      accessibilitySummary({ captionTracks: reviewed, hasTranscript: true, audioDescription: "not_needed" }).complete,
    ).toBe(true);
    expect(
      accessibilitySummary({ captionTracks: reviewed, hasTranscript: true, audioDescription: null }).complete,
    ).toBe(false);
  });

  it("counts report rows", () => {
    expect(
      countRows([
        { captions: "reviewed", transcript: true, audioDescription: "included", complete: true },
        { captions: "auto", transcript: false, audioDescription: null, complete: false },
        { captions: "none", transcript: false, audioDescription: "not_needed", complete: false },
      ]),
    ).toEqual({
      total: 3,
      complete: 1,
      captions: { none: 1, auto: 1, reviewed: 1 },
      transcript: 1,
      audioDescriptionStated: 2,
    });
  });
});

describe("the CSV export", () => {
  it("quotes cells with commas, quotes and line breaks", () => {
    expect(csvCell('Say "hi", then\nleave')).toBe('"Say ""hi"", then\nleave"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(true)).toBe("true");
  });

  it("defuses cells a spreadsheet would run as formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-1")).toBe("'-1");
  });

  it("ends every row with CRLF", () => {
    expect(toCsv(["a", "b"], [["1", 2]])).toBe("a,b\r\n1,2\r\n");
  });
});
