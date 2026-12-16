/** An address range: `10.0.0.0/8`, `2001:db8::/32`, or one address (`127.0.0.1`, a /32 or /128). */
export interface Cidr {
  version: 4 | 6;
  network: bigint;
  bits: number;
}

function parseIpv4(text: string): bigint | null {
  const parts = text.split(".");
  if (parts.length !== 4) return null;
  let value = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = (value << 8n) | BigInt(octet);
  }
  return value;
}

function parseIpv6Groups(text: string): number[] | null {
  if (text === "") return [];
  const groups: number[] = [];
  const parts = text.split(":");
  for (const [index, part] of parts.entries()) {
    // An embedded IPv4 tail (::ffff:192.0.2.1) is two groups.
    if (index === parts.length - 1 && part.includes(".")) {
      const v4 = parseIpv4(part);
      if (v4 === null) return null;
      groups.push(Number(v4 >> 16n), Number(v4 & 0xff_ffn));
      continue;
    }
    if (!/^[0-9a-f]{1,4}$/i.test(part)) return null;
    groups.push(Number.parseInt(part, 16));
  }
  return groups;
}

function parseIpv6(text: string): bigint | null {
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const head = parseIpv6Groups(halves[0] ?? "");
  const tail = halves.length === 2 ? parseIpv6Groups(halves[1] ?? "") : [];
  if (!head || !tail) return null;
  const missing = 8 - head.length - tail.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array.from({ length: halves.length === 2 ? missing : 0 }, () => 0), ...tail];
  return groups.reduce((value, group) => (value << 16n) | BigInt(group), 0n);
}

/** An address as a number, with IPv4-mapped IPv6 (`::ffff:1.2.3.4`) read as IPv4; null when not an IP. */
export function parseIp(text: string): { version: 4 | 6; value: bigint } | null {
  const trimmed = text
    .trim()
    .replaceAll(/^\[|\]$/g, "")
    .replace(/%.*$/, "");
  const v4 = parseIpv4(trimmed);
  if (v4 !== null) return { version: 4, value: v4 };
  const v6 = parseIpv6(trimmed);
  if (v6 === null) return null;
  if (v6 >> 32n === 0xff_ffn) return { version: 4, value: v6 & 0xff_ff_ff_ffn };
  return { version: 6, value: v6 };
}

/** One range, or null when the text is not one. */
export function parseCidr(text: string): Cidr | null {
  const [address = "", prefix, ...rest] = text.trim().split("/");
  if (rest.length > 0) return null;
  const ip = parseIp(address);
  if (!ip) return null;
  const width = ip.version === 4 ? 32 : 128;
  if (prefix !== undefined && !/^\d{1,3}$/.test(prefix)) return null;
  const bits = prefix === undefined ? width : Number(prefix);
  if (bits > width) return null;
  const shift = BigInt(width - bits);
  return { version: ip.version, network: (ip.value >> shift) << shift, bits };
}

/** True when `address` is inside any of `ranges`. */
export function inRanges(address: string, ranges: readonly Cidr[]): boolean {
  const ip = parseIp(address);
  if (!ip) return false;
  return ranges.some((range) => {
    if (range.version !== ip.version) return false;
    const shift = BigInt((ip.version === 4 ? 32 : 128) - range.bits);
    return (ip.value >> shift) << shift === range.network;
  });
}

/** A comma-separated list of ranges; throws on the first entry that is not one. */
export function parseCidrList(text: string | undefined): Cidr[] {
  return (text ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const range = parseCidr(entry);
      if (!range) throw new TypeError(`"${entry}" is not an IP address or CIDR range`);
      return range;
    });
}

/** True when every comma-separated entry of `text` is an address or a range (env validation). */
export function isCidrList(text: string): boolean {
  return text
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .every((entry) => parseCidr(entry) !== null);
}
