import { appendFile } from "node:fs/promises";

import { env } from "../env.ts";

/** Appends Markdown to the GitHub Actions job summary; prints it to the log when there is none (a local run). */
export async function writeSummary(markdown: string): Promise<void> {
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  else console.warn(markdown);
}

/** A Markdown table from a header row and the rows below it. */
export function markdownTable(header: string[], rows: string[][]): string {
  const line = (cells: string[]): string => `| ${cells.join(" | ")} |`;
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}
