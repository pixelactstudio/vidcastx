/** An email address with an optional display name, as in `Vidcastx <no-reply@videos.example.com>`. */
export interface Mailbox {
  name: string | null;
  address: string;
}

/** One `@`, no spaces or angle brackets, a host name after the `@`. */
const ADDRESS = /^[^\s@<>()",;:]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/i;
/** The `<address>` at the end of `Name <address>`; what comes before it is the name. */
const ANGLE_ADDRESS = /<(?<address>[^<>]+)>$/;

function unquote(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replaceAll(String.raw`\"`, '"');
  }
  return trimmed;
}

/**
 * Parses `Name <address>` or a bare `address`. Throws a `TypeError` naming
 * `setting` when the value is not a usable mailbox, so a typo stops the API
 * at startup instead of bouncing the first verification email.
 */
export function parseMailbox(value: string, setting: string): Mailbox {
  const trimmed = value.trim();
  const match = ANGLE_ADDRESS.exec(trimmed);
  const quotedName = match ? trimmed.slice(0, match.index) : undefined;
  const name = quotedName === undefined || unquote(quotedName) === "" ? null : unquote(quotedName);
  const address = (match?.groups?.address ?? trimmed).trim();
  if (!ADDRESS.test(address)) {
    throw new TypeError(`${setting} must be an email address or "Name <address>", got "${value}"`);
  }
  return { name, address };
}

/** The domain part of a mailbox's address, lower case. */
export function mailboxDomain(mailbox: Mailbox): string {
  return mailbox.address.slice(mailbox.address.lastIndexOf("@") + 1).toLowerCase();
}

/** Formats a mailbox for a header, quoting the name when it holds characters with a meaning there. */
export function formatMailbox(mailbox: Mailbox): string {
  if (!mailbox.name) return mailbox.address;
  const name = /[",.;:<>@()[\]\\]/.test(mailbox.name)
    ? `"${mailbox.name.replaceAll('"', String.raw`\"`)}"`
    : mailbox.name;
  return `${name} <${mailbox.address}>`;
}
