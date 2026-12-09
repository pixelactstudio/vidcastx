// Playback the way a player does it: the metadata, the HLS master playlist, one rendition's playlist and the first
// segments, which are presigned URLs on the storage address. Public, so no API key.
import { check, sleep } from "k6";

import { API_URL, get, summarize } from "./common.js";

const PLAYBACK_ID = __ENV.PLAYBACK_ID;
const PEAK_VUS = Number(__ENV.PLAYBACK_VUS || 20);
const SEGMENTS_PER_VIEW = 3;

export const options = {
  scenarios: {
    playback: {
      executor: "ramping-vus",
      startVUs: 0,
      stages: [
        { duration: "30s", target: PEAK_VUS },
        { duration: "1m", target: PEAK_VUS },
        { duration: "15s", target: 0 },
      ],
      gracefulRampDown: "10s",
    },
  },
  // About 20 times what the first nightly measured (p95 of 2 to 7 ms) on GitHub's runner, which hosts the whole stack and
  // k6 itself: a regression trips them, runner noise does not.
  thresholds: {
    http_req_failed: ["rate<0.01"],
    checks: ["rate>0.99"],
    "http_req_duration{kind:metadata}": ["p(95)<100"],
    "http_req_duration{kind:master}": ["p(95)<100"],
    "http_req_duration{kind:rendition}": ["p(95)<100"],
    "http_req_duration{kind:segment}": ["p(95)<200"],
  },
};

/** The playlist's URIs (lines that are not tags), resolved against the playlist's own URL. */
function urisOf(playlist, playlistUrl) {
  const directory = playlistUrl.split("?")[0].replace(/[^/]*$/, "");
  return playlist
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"))
    .map((uri) => (uri.startsWith("http") ? uri : directory + uri));
}

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

export default function playback() {
  const metadataResponse = get(`${API_URL}/api/v1/playback/${PLAYBACK_ID}`, "metadata");
  const metadataOk = check(metadataResponse, { "metadata is 200": (response) => response.status === 200 });
  if (!metadataOk) return;
  const masterUrl = metadataResponse.json("playbackUrl");

  const masterResponse = get(masterUrl, "master");
  const masterOk = check(masterResponse, {
    "master playlist is 200": (response) => response.status === 200,
    "master playlist is HLS": (response) => response.body.startsWith("#EXTM3U"),
  });
  if (!masterOk) return;

  const renditionUrl = pick(urisOf(masterResponse.body, masterUrl));
  const renditionResponse = get(renditionUrl, "rendition");
  const renditionOk = check(renditionResponse, { "rendition playlist is 200": (response) => response.status === 200 });
  if (!renditionOk) return;

  for (const segmentUrl of urisOf(renditionResponse.body, renditionUrl).slice(0, SEGMENTS_PER_VIEW)) {
    const segmentResponse = get(segmentUrl, "segment");
    check(segmentResponse, {
      "segment is 200": (response) => response.status === 200,
      "segment has content": (response) => response.body.length > 0,
    });
  }
  sleep(1);
}

export function handleSummary(data) {
  return summarize("playback", data);
}
