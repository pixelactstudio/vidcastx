const BROWSERS = [
  { name: "Edge", pattern: /Edg\// },
  { name: "Opera", pattern: /OPR\// },
  { name: "Firefox", pattern: /Firefox\// },
  { name: "Chrome", pattern: /Chrome\// },
  { name: "Safari", pattern: /Safari\// },
] as const;

const SYSTEMS = [
  { name: "iOS", pattern: /iPhone|iPad/ },
  { name: "Android", pattern: /Android/ },
  { name: "macOS", pattern: /Mac OS X|Macintosh/ },
  { name: "Windows", pattern: /Windows/ },
  { name: "Linux", pattern: /Linux/ },
] as const;

/** `Chrome on macOS` from a User-Agent header; good enough to tell one's own devices apart. */
export function describeUserAgent(userAgent: string | null | undefined): string {
  if (!userAgent) return "Unknown device";
  const browser = BROWSERS.find((entry) => entry.pattern.test(userAgent))?.name;
  const system = SYSTEMS.find((entry) => entry.pattern.test(userAgent))?.name;
  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown device";
}
