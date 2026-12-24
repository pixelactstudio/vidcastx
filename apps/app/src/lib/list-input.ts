import { z } from "zod";

/** Distinct, trimmed entries of a list typed one per line (commas also separate). */
export function parseList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((entry) => entry.trim())
        .filter(Boolean),
    ),
  ];
}

/** A stored list as the text box shows it: one entry per line. */
export function formatList(entries: readonly string[] | null | undefined): string {
  return (entries ?? []).join("\n");
}

// A first check only, so a typo is caught before saving; the API validates every entry exactly.
const DOMAIN = /^(?:\*\.)?[a-z\d](?:[a-z\d-]*[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]*[a-z\d])?)*\.?$/i;
const ADDRESS = /^[\da-f.:]+(?:\/\d{1,3})?$/i;

function listOf(pattern: RegExp, max: number, describe: (entry: string) => string) {
  return z.string().superRefine((value, context) => {
    const entries = parseList(value);
    const bad = entries.find((entry) => !pattern.test(entry));
    if (bad !== undefined) context.addIssue({ code: "custom", message: describe(bad) });
    else if (entries.length > max) context.addIssue({ code: "custom", message: `Use at most ${String(max)} entries` });
  });
}

/** Host names, one per line: `example.com` or `*.example.com` for its subdomains. */
export const DomainListSchema = listOf(
  DOMAIN,
  50,
  (entry) => `"${entry}" is not a host name. Use example.com or *.example.com, without https:// or a path`,
);

/** Addresses and CIDR ranges, one per line: `203.0.113.7`, `10.0.0.0/8`, `2001:db8::/32`. */
export const AddressListSchema = listOf(
  ADDRESS,
  100,
  (entry) => `"${entry}" is not an address or range. Use 203.0.113.7 or 10.0.0.0/8`,
);
