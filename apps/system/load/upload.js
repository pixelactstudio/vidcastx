// The upload API an application calls: create a draft video, start a multipart upload, sign a part, put the part
// to storage and abort. It stops short of `complete`, which would queue a transcode per iteration and measure FFmpeg.
import { check, sleep } from "k6";
import http from "k6/http";

import { API_URL, apiHeaders, summarize } from "./common.js";

const PEAK_VUS = Number(__ENV.UPLOAD_VUS || 5);
const PART = new Uint8Array(256 * 1024).buffer;

export const options = {
  scenarios: {
    upload: {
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
    "http_req_duration{kind:create}": ["p(95)<200"],
    "http_req_duration{kind:init}": ["p(95)<200"],
    "http_req_duration{kind:sign}": ["p(95)<100"],
    "http_req_duration{kind:put}": ["p(95)<300"],
    "http_req_duration{kind:abort}": ["p(95)<200"],
  },
};

function call(method, url, kind, body) {
  const payload = body === undefined ? null : JSON.stringify(body);
  return http.request(method, url, payload, { headers: apiHeaders(), tags: { kind } });
}

export default function upload() {
  const created = call("POST", `${API_URL}/api/v1/videos`, "create", {
    filename: "load.mp4",
    contentType: "video/mp4",
    title: `Load ${__VU}-${__ITER}`,
    visibility: "private",
  });
  if (!check(created, { "video is created": (response) => response.status === 200 })) return;
  const videoId = created.json("data.id");
  const multipart = `${API_URL}/api/v1/videos/${videoId}/multipart`;

  const started = call("POST", `${multipart}/init`, "init", { contentType: "video/mp4" });
  if (!check(started, { "upload is started": (response) => response.status === 200 })) return;
  const uploadId = started.json("uploadId");

  const signed = call("GET", `${multipart}/sign-part?uploadId=${encodeURIComponent(uploadId)}&partNumber=1`, "sign");
  if (!check(signed, { "part is signed": (response) => response.status === 200 })) return;

  const stored = http.put(signed.json("url"), PART, { tags: { kind: "put" } });
  check(stored, { "part is stored": (response) => response.status === 200 });

  const aborted = call("DELETE", `${multipart}/abort`, "abort", { uploadId });
  check(aborted, { "upload is aborted": (response) => response.status === 200 });
  sleep(1);
}

export function handleSummary(data) {
  return summarize("upload", data);
}
