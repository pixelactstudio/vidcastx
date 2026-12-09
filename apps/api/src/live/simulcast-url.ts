import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

import type { ResolveHost } from "../webhooks/url-guard";
import { isPrivateAddress } from "../webhooks/url-guard";

export type SimulcastUrlCheck = { ok: true; url: string } | { ok: false; error: string };

const resolveWithDns: ResolveHost = async (hostname) =>
  // oxlint-disable-next-line typescript/no-deprecated -- the API runs on Bun; keep the option its dns.lookup has always honoured
  (await lookup(hostname, { all: true, verbatim: true })).map((entry) => entry.address);

/**
 * The shape of a simulcast server URL, without touching the network:
 * `rtmp://` or `rtmps://`, a host, no credentials, no fragment. The key is
 * a separate field, so the URL is what the platform calls its "server" or
 * "stream URL" (for example `rtmp://a.rtmp.youtube.com/live2`). Returns it
 * without a trailing slash.
 */
export function parseSimulcastUrl(raw: string): SimulcastUrlCheck {
  const trimmed = raw.trim();
  if (!URL.canParse(trimmed)) return { ok: false, error: "The server URL is not valid" };
  const url = new URL(trimmed);
  if (url.protocol !== "rtmp:" && url.protocol !== "rtmps:") {
    return { ok: false, error: "The server URL must start with rtmp:// or rtmps://" };
  }
  if (url.hostname === "") return { ok: false, error: "The server URL needs a host" };
  if (url.username || url.password) return { ok: false, error: "The server URL must not contain credentials" };
  if (url.hash) return { ok: false, error: "The server URL must not contain a fragment" };
  return { ok: true, url: trimmed.replace(/\/+$/, "") };
}

/**
 * `parseSimulcastUrl`, then the SSRF guard webhooks use: every address the
 * host resolves to must be public, so a target cannot make the live worker
 * push into the install's own network (unless `allowPrivate`). Checked when
 * a target is saved and again each time the worker asks for its targets.
 */
export async function checkSimulcastUrl(
  raw: string,
  { allowPrivate, resolve = resolveWithDns }: { allowPrivate: boolean; resolve?: ResolveHost },
): Promise<SimulcastUrlCheck> {
  const parsed = parseSimulcastUrl(raw);
  if (!parsed.ok || allowPrivate) return parsed;

  const hostname = new URL(parsed.url).hostname.replace(/^\[(.*)\]$/, "$1");
  let addresses: string[];
  if (isIP(hostname) === 0) {
    try {
      addresses = await resolve(hostname);
    } catch (error) {
      console.warn("[simulcast] Could not resolve %s", hostname, error);
      return { ok: false, error: "The server's host could not be resolved" };
    }
  } else {
    addresses = [hostname];
  }
  if (addresses.length === 0) return { ok: false, error: "The server's host could not be resolved" };
  if (addresses.some((address) => isPrivateAddress(address))) {
    return { ok: false, error: "The server URL must not point to a private, loopback or link-local address" };
  }
  return parsed;
}

/** The URL FFmpeg publishes to: the server, then the key as the last path segment (what OBS does). */
export function publishUrlOf(serverUrl: string, streamKey: string): string {
  return `${serverUrl.replace(/\/+$/, "")}/${streamKey}`;
}
