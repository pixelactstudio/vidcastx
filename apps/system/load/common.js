// Shared by the k6 scenarios. k6 runs these files in its own JavaScript runtime (a container, see
// src/nightly-load.ts), not in Node: the imports below are k6 modules, and `__ENV` is its environment.
import http from "k6/http";

export const API_URL = __ENV.API_URL;
export const API_KEY = __ENV.API_KEY;

/** Rounds to one decimal, for the tables. */
function round(value) {
  return Math.round(value * 10) / 10;
}

function metricRow(name, metric) {
  const values = metric.values ?? {};
  if (values["p(95)"] !== undefined) {
    return `| \`${name}\` | ${round(values.avg)} ms | ${round(values["p(95)"])} ms | ${round(values.max)} ms |`;
  }
  return null;
}

function thresholdRows(metrics) {
  const rows = [];
  for (const [name, metric] of Object.entries(metrics)) {
    for (const [expression, result] of Object.entries(metric.thresholds ?? {})) {
      rows.push(`| \`${name}\` | \`${expression}\` | ${result.ok ? "passed" : "**FAILED**"} |`);
    }
  }
  return rows;
}

/**
 * The end-of-test summary: thresholds first, then the timings, as Markdown for the job summary (`/reports/<name>.md`),
 * the raw data (`/reports/<name>.json`) and the same Markdown on the log.
 */
export function summarize(name, data) {
  const metrics = data.metrics;
  const timings = Object.entries(metrics)
    .filter(([metricName]) => metricName.startsWith("http_req_duration"))
    .map(([metricName, metric]) => metricRow(metricName, metric))
    .filter((row) => row !== null);
  const failed = metrics.http_req_failed?.values?.rate ?? 0;
  const checks = metrics.checks?.values?.rate ?? 1;
  const iterations = metrics.iterations?.values ?? { count: 0, rate: 0 };
  const markdown = [
    `#### k6 \`${name}\``,
    "",
    `${iterations.count} iterations (${round(iterations.rate)}/s), ${round(failed * 100)}% of requests failed, ${round(checks * 100)}% of checks passed.`,
    "",
    "| Metric | Threshold | Result |",
    "| --- | --- | --- |",
    ...thresholdRows(metrics),
    "",
    "| Request time | avg | p(95) | max |",
    "| --- | --- | --- | --- |",
    ...timings,
    "",
  ].join("\n");
  return {
    stdout: markdown,
    [`/reports/${name}.md`]: markdown,
    [`/reports/${name}.json`]: JSON.stringify(data, null, 2),
  };
}

/** Request headers of an API-key client. */
export function apiHeaders(extra) {
  return { Authorization: `Bearer ${API_KEY}`, "Content-Type": "application/json", ...extra };
}

/** GET with the request tagged by what it fetches, so thresholds can name it. */
export function get(url, kind, params) {
  return http.get(url, { ...params, tags: { kind } });
}
