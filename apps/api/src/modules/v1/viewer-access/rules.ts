import { inRanges, parseCidr } from "@server/lib/cidr";

/**
 * A host name an embed domain list accepts: `example.com`, `localhost`, or `*.example.com` for every
 * subdomain (not the apex itself). Letters, digits and hyphens; no scheme, port or path.
 */
export const DOMAIN_PATTERN = String.raw`^(\*\.)?[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*\.?$`;
const DOMAIN = new RegExp(DOMAIN_PATTERN);

/** Most entries in an embed domain list, and in each address list. */
export const MAX_EMBED_DOMAINS = 50;
export const MAX_IP_RULES = 100;

/** An entry of a domain list as it is stored and compared: trimmed, lower case, no trailing dot. */
export function normalizeDomain(entry: string): string {
  return entry.trim().toLowerCase().replace(/\.$/, "");
}

export function isDomainPattern(entry: string): boolean {
  return entry.length <= 253 && DOMAIN.test(entry.trim());
}

/** Distinct, normalized domains, in the order given. */
export function normalizeDomains(entries: readonly string[]): string[] {
  return [...new Set(entries.map((entry) => normalizeDomain(entry)).filter(Boolean))];
}

/** Distinct, trimmed address rules, in the order given. */
export function normalizeIpRules(entries: readonly string[]): string[] {
  return [...new Set(entries.map((entry) => entry.trim()).filter(Boolean))];
}

/** The first entry that is not an address or a CIDR range, or null when all are. */
export function invalidIpRule(entries: readonly string[]): string | null {
  return entries.find((entry) => parseCidr(entry) === null) ?? null;
}

/** Whether `host` is `pattern`, or a subdomain of it for a `*.` pattern. */
export function hostMatches(host: string, pattern: string): boolean {
  const name = normalizeDomain(host);
  if (pattern.startsWith("*.")) return name.endsWith(pattern.slice(1)) && name.length > pattern.length - 1;
  return name === pattern;
}

function hostnameOf(value: string | null): string | null {
  if (!value || value === "null" || !URL.canParse(value)) return null;
  const { hostname } = new URL(value);
  return hostname === "" ? null : hostname.toLowerCase();
}

/**
 * The site a request comes from, as the browser tells it: the host of `Origin`, else of `Referer`.
 * Null when it sends neither (a native app, a `no-referrer` policy, a server).
 */
export function requestSite(headers: Headers): string | null {
  return hostnameOf(headers.get("origin")) ?? hostnameOf(headers.get("referer"));
}

/** The restrictions a playback request is checked against, as resolved for one playback ID. */
export interface PlaybackRestrictions {
  /** Host names that may embed and play it; empty: any site. */
  embedDomains: readonly string[];
  /** Addresses and ranges that may play it; empty: any address. */
  ipAllowList: readonly string[];
  /** Addresses and ranges that may not play it. */
  ipDenyList: readonly string[];
}

/** Who is asking: the client address and the site the browser says the request comes from. */
export interface PlaybackViewer {
  ip: string;
  site: string | null;
}

export const NETWORK_REFUSED = "Playback is not allowed from this network";
export const SITE_REFUSED = "Playback is not allowed on this website";

function inRules(ip: string, rules: readonly string[]): boolean {
  const ranges = rules.flatMap((rule) => {
    const range = parseCidr(rule);
    return range ? [range] : [];
  });
  return inRanges(ip, ranges);
}

/**
 * Why `viewer` may not play under `restrictions`, or null when it may. The deny list wins over the
 * allow list. A request that names no site passes the domain check (players outside a browser send
 * none), and so does one from this install's own pages (`ownHosts`: the watch page and the embed).
 */
export function playbackRefusal(
  restrictions: PlaybackRestrictions,
  viewer: PlaybackViewer,
  ownHosts: readonly string[],
): string | null {
  if (restrictions.ipDenyList.length > 0 && inRules(viewer.ip, restrictions.ipDenyList)) return NETWORK_REFUSED;
  if (restrictions.ipAllowList.length > 0 && !inRules(viewer.ip, restrictions.ipAllowList)) return NETWORK_REFUSED;
  const { site } = viewer;
  if (!site || restrictions.embedDomains.length === 0 || ownHosts.includes(site)) return null;
  return restrictions.embedDomains.some((pattern) => hostMatches(site, pattern)) ? null : SITE_REFUSED;
}
