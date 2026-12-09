import { appendFile } from "node:fs/promises";

import { env } from "../env.ts";

/** Appends Markdown to the GitHub Actions job summary; prints it to the log when there is none (a local run). */
export async function writeSummary(markdown: string): Promise<void> {
  if (env.GITHUB_STEP_SUMMARY) await appendFile(env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  else console.warn(markdown);
}

function tableRow(cells: string[]): string {
  return `| ${cells.join(" | ")} |`;
}

/** A Markdown table from a header row and the rows below it. */
export function markdownTable(header: string[], rows: string[][]): string {
  return [tableRow(header), tableRow(header.map(() => "---")), ...rows.map((row) => tableRow(row))].join("\n");
}
