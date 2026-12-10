import { GENERIC_FAILURE_REASON, transcoderFailureMessage } from "@server/modules/v1/videos/failure-reasons";
import { describe, expect, it } from "vitest";

describe("transcoderFailureMessage (TX-11)", () => {
  it("turns a transcoder failure code into a message of the API's own", () => {
    expect(transcoderFailureMessage("unreadable_input: whatever the worker wrote")).toBe(
      "The file could not be read as a video; it may be damaged or in an unsupported format",
    );
    expect(transcoderFailureMessage("input_too_long: 13 hours")).toBe("The video is longer than this server accepts");
    expect(transcoderFailureMessage("timed_out: x")).toBe("Processing took too long and was stopped");
  });

  it("never passes on the worker's own words", () => {
    const message = transcoderFailureMessage("no_video_stream: /tmp/vidcastx-transcode-1/source-video.mp4");
    expect(message).toBe("The file has no video track");
  });

  it("keeps the generic reason for an internal failure, an unknown code or an uncoded reason", () => {
    expect(transcoderFailureMessage("internal: Processing failed on the server")).toBe(GENERIC_FAILURE_REASON);
    expect(transcoderFailureMessage("made_up: x")).toBe(GENERIC_FAILURE_REASON);
    expect(transcoderFailureMessage("ffmpeg exited 1: /tmp/secret/path")).toBe(GENERIC_FAILURE_REASON);
    expect(transcoderFailureMessage(null)).toBe(GENERIC_FAILURE_REASON);
  });
});
