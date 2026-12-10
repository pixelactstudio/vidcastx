import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

/**
 * SSRF guard for webhook URLs. A customer-supplied URL must not let the API
 * reach loopback, private networks or cloud metadata endpoints. Checked
 * when an endpoint is saved and again before every delivery (DNS can
 * change in between).
 */
const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8], // "this" network
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier-grade NAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15], // benchmarking
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved + broadcast
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 96], // unspecified, loopback and the deprecated IPv4-compatible range
  ["64:ff9b::", 96], // NAT64: translates to any IPv4 address, private ones included
  ["2002::", 16], // 6to4: embeds any IPv4 address, private ones included
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** True for loopback, private, link-local, multicast and reserved addresses. */
export function isPrivateAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return blocked.check(ip, "ipv4");
  if (family === 6) return blocked.check(ip, "ipv6");
  return true; // not an IP at all: refuse rather than guess
}

export type UrlCheck = { ok: true } | { ok: false; error: string };

/**
 * A validated target. `addresses` are the public IPs the host resolved to;
 * connect to those (see `pinToAddress`) so a second DNS lookup cannot
 * answer differently. Empty when there is nothing to pin: the URL already
 * is an IP literal, or private targets are allowed.
 */
export type WebhookTarget = { ok: true; addresses: string[] } | { ok: false; error: string };

export type ResolveHost = (hostname: string) => Promise<string[]>;

const resolveWithDns: ResolveHost = async (hostname) =>
  // oxlint-disable-next-line typescript/no-deprecated -- the API runs on Bun; keep the option its dns.lookup has always honoured
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

interface GuardOptions {
  allowPrivate: boolean;
  resolve?: ResolveHost;
  /** Which addresses count as private; `isPrivateAddress` unless a test needs a local server to pass. */
  isPrivate?: (ip: string) => boolean;
}

/**
 * Validate a webhook target: http(s), no embedded credentials, and every
 * address the host resolves to is public (unless `allowPrivate`).
 */
export async function resolveWebhookTarget(
  raw: string,
  { allowPrivate, resolve = resolveWithDns, isPrivate = isPrivateAddress }: GuardOptions,
): Promise<WebhookTarget> {
  if (!URL.canParse(raw)) return { ok: false, error: "URL is not valid" };
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, error: "URL must use http or https" };
  }
  if (url.username || url.password) return { ok: false, error: "URL must not contain credentials" };
  if (allowPrivate) return { ok: true, addresses: [] };

  const hostname = url.hostname.replace(/^\[(.*)\]$/, "$1");
  const isLiteral = isIP(hostname) !== 0;
  let addresses: string[];
  if (isLiteral) {
    addresses = [hostname];
  } else {
    try {
      addresses = await resolve(hostname);
    } catch (error) {
      console.warn(`[webhooks] Could not resolve ${hostname}`, error);
      return { ok: false, error: "URL host could not be resolved" };
    }
  }
  if (addresses.length === 0) return { ok: false, error: "URL host could not be resolved" };
  if (addresses.some((address) => isPrivate(address))) {
    return { ok: false, error: "URL must not point to a private, loopback or link-local address" };
  }
  return { ok: true, addresses: isLiteral ? [] : addresses };
}

/** Same checks as `resolveWebhookTarget`, for callers that only need the verdict (saving an endpoint). */
export async function checkWebhookUrl(raw: string, options: GuardOptions): Promise<UrlCheck> {
  const target = await resolveWebhookTarget(raw, options);
  return target.ok ? { ok: true } : target;
}

/** A request URL that connects to `address` while the origin still thinks it is talking to the hostname. */
export interface PinnedTarget {
  url: string;
  /** Value for the `Host` header (hostname plus a non-default port). */
  host: string;
  /** TLS server name (SNI and certificate check); undefined over plain http. */
  serverName: string | undefined;
}

export function pinToAddress(raw: string, address: string): PinnedTarget {
  const url = new URL(raw);
  const host = url.host;
  const serverName = url.protocol === "https:" ? url.hostname : undefined;
  url.hostname = isIP(address) === 6 ? `[${address}]` : address;
  return { url: url.toString(), host, serverName };
}
