import { createServer } from "node:net";
import type { Socket } from "node:net";

export interface ParsedPart {
  contentType: string;
  /** The decoded body (transfer encoding undone, read as UTF-8). */
  body: string;
}

export interface ReceivedEmail {
  /** The envelope sender (`MAIL FROM`). */
  from: string;
  /** The envelope recipients (`RCPT TO`). */
  recipients: string[];
  /** The login the client authenticated with, or null. */
  authenticatedAs: { user: string; pass: string } | null;
  /** Message headers, lower-cased names, folded lines joined. */
  headers: Record<string, string>;
  /** The MIME parts of the message (one part for a single-part message). */
  parts: ParsedPart[];
}

export interface FakeSmtpOptions {
  /** Require this login (AUTH PLAIN or LOGIN). Without it the server advertises no AUTH. */
  credentials?: { user: string; pass: string };
  /** Answer `550` for these recipient addresses. */
  refuseRecipients?: string[];
}

export interface FakeSmtpServer {
  host: string;
  port: number;
  messages: ReceivedEmail[];
  /** How many TCP connections the server has accepted. */
  connectionCount: () => number;
  close: () => Promise<void>;
}

const CRLF = "\r\n";
const END_OF_DATA = `${CRLF}.${CRLF}`;

function decodeQuotedPrintable(text: string): Buffer {
  const unfolded = text.replaceAll(/=\r?\n/g, "");
  const bytes: number[] = [];
  for (let index = 0; index < unfolded.length; index += 1) {
    const hex = unfolded.slice(index + 1, index + 3);
    if (unfolded[index] === "=" && /^[0-9A-F]{2}$/i.test(hex)) {
      bytes.push(Number.parseInt(hex, 16));
      index += 2;
    } else {
      bytes.push(unfolded.codePointAt(index) ?? 0);
    }
  }
  return Buffer.from(bytes);
}

function decodeBody(body: string, transferEncoding: string): string {
  switch (transferEncoding.toLowerCase()) {
    case "quoted-printable": {
      return decodeQuotedPrintable(body).toString("utf8");
    }
    case "base64": {
      return Buffer.from(body, "base64").toString("utf8");
    }
    default: {
      return body;
    }
  }
}

function parseHeaders(block: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const line of block.replaceAll(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon > 0) headers[line.slice(0, colon).toLowerCase()] = line.slice(colon + 1).trim();
  }
  return headers;
}

function splitHeadersAndBody(text: string): { headers: Record<string, string>; body: string } {
  const separator = text.indexOf(`${CRLF}${CRLF}`);
  if (separator === -1) return { headers: parseHeaders(text), body: "" };
  return { headers: parseHeaders(text.slice(0, separator)), body: text.slice(separator + 4) };
}

function parseParts(headers: Record<string, string>, body: string): ParsedPart[] {
  const contentType = headers["content-type"] ?? "text/plain";
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1];
  if (!boundary) {
    return [{ contentType, body: decodeBody(body, headers["content-transfer-encoding"] ?? "7bit") }];
  }
  return body
    .split(`--${boundary}`)
    .slice(1)
    .filter((section) => !section.startsWith("--"))
    .flatMap((section) => {
      const part = splitHeadersAndBody(section.replace(/^\r?\n/, ""));
      return parseParts(part.headers, part.body.replace(/\r?\n$/, ""));
    });
}

/** Decode an RFC 2047 header value such as `=?UTF-8?Q?Verify_=C3=A9?=`. */
function decodeHeaderWords(value: string): string {
  return value.replaceAll(/=\?utf-8\?([qb])\?([^?]*)\?=/gi, (_match, kind: string, text: string) =>
    kind.toLowerCase() === "b"
      ? Buffer.from(text, "base64").toString("utf8")
      : decodeQuotedPrintable(text.replaceAll("_", " ")).toString("utf8"),
  );
}

export function parseMessage(raw: string): Pick<ReceivedEmail, "headers" | "parts"> {
  const { headers, body } = splitHeadersAndBody(raw);
  const decoded = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name, decodeHeaderWords(value)]));
  return { headers: decoded, parts: parseParts(headers, body) };
}

function addressOf(argument: string): string {
  return /<([^>]*)>/.exec(argument)?.[1] ?? "";
}

/** One SMTP conversation. Returns a function to feed it the bytes the client sends. */
function conversation(socket: Socket, options: FakeSmtpOptions, onMessage: (message: ReceivedEmail) => void) {
  const reply = (line: string): void => {
    socket.write(`${line}${CRLF}`);
  };
  let buffer = "";
  let inData = false;
  let authStep: "none" | "plain" | "login-user" | "login-pass" = "none";
  let loginUser = "";
  let authenticatedAs: ReceivedEmail["authenticatedAs"] = null;
  let from = "";
  let recipients: string[] = [];

  const checkLogin = (user: string, pass: string): void => {
    const expected = options.credentials;
    if (expected?.user === user && expected.pass === pass) {
      authenticatedAs = { user, pass };
      reply("235 2.7.0 Authentication successful");
    } else {
      reply("535 5.7.8 Authentication credentials invalid");
    }
  };

  const handleAuthData = (line: string): void => {
    const decoded = Buffer.from(line, "base64").toString("utf8");
    if (authStep === "plain") {
      const [, user = "", pass = ""] = decoded.split("\0");
      authStep = "none";
      checkLogin(user, pass);
    } else if (authStep === "login-user") {
      loginUser = decoded;
      authStep = "login-pass";
      reply("334 UGFzc3dvcmQ6");
    } else {
      authStep = "none";
      checkLogin(loginUser, decoded);
    }
  };

  const startAuth = (argument: string): void => {
    const [mechanism = "", initial] = argument.split(" ");
    if (mechanism.toUpperCase() === "PLAIN") {
      authStep = "plain";
      if (initial) handleAuthData(initial);
      else reply("334 ");
    } else if (mechanism.toUpperCase() === "LOGIN") {
      authStep = "login-user";
      reply("334 VXNlcm5hbWU6");
    } else {
      reply("504 5.5.4 Unrecognized authentication type");
    }
  };

  const handleCommand = (line: string): void => {
    const space = line.indexOf(" ");
    const verb = (space === -1 ? line : line.slice(0, space)).toUpperCase();
    const argument = space === -1 ? "" : line.slice(space + 1);
    if (verb === "EHLO") {
      const auth = options.credentials ? [`250-AUTH PLAIN LOGIN`] : [];
      socket.write(["250-fake.smtp.test", ...auth, "250 8BITMIME"].join(CRLF) + CRLF);
    } else if (verb === "HELO") reply("250 fake.smtp.test");
    else if (verb === "AUTH") startAuth(argument);
    else if (verb === "MAIL") {
      if (options.credentials && !authenticatedAs) {
        reply("530 5.7.0 Authentication required");
        return;
      }
      from = addressOf(argument);
      recipients = [];
      reply("250 2.1.0 Ok");
    } else if (verb === "RCPT") {
      const recipient = addressOf(argument);
      if (options.refuseRecipients?.includes(recipient)) {
        reply("550 5.1.1 Mailbox unavailable");
      } else {
        recipients.push(recipient);
        reply("250 2.1.5 Ok");
      }
    } else if (verb === "DATA") {
      inData = true;
      reply("354 End data with <CR><LF>.<CR><LF>");
    } else if (verb === "RSET" || verb === "NOOP") reply("250 2.0.0 Ok");
    else if (verb === "QUIT") {
      reply("221 2.0.0 Bye");
      socket.end();
    } else reply("502 5.5.2 Command not recognized");
  };

  const finishData = (data: string): void => {
    // Undo dot-stuffing: a line the client started with "." arrives with a second one.
    const raw = data.replaceAll(`${CRLF}..`, `${CRLF}.`);
    onMessage({ from, recipients, authenticatedAs, ...parseMessage(raw) });
    inData = false;
    reply("250 2.0.0 Ok: queued");
  };

  return (chunk: string): void => {
    buffer += chunk;
    for (;;) {
      if (inData) {
        const end = buffer.indexOf(END_OF_DATA);
        if (end === -1) return;
        finishData(buffer.slice(0, end));
        buffer = buffer.slice(end + END_OF_DATA.length);
        continue;
      }
      const lineEnd = buffer.indexOf(CRLF);
      if (lineEnd === -1) return;
      const line = buffer.slice(0, lineEnd);
      buffer = buffer.slice(lineEnd + 2);
      if (authStep === "none") handleCommand(line);
      else handleAuthData(line);
    }
  };
}

/**
 * An SMTP server in this process (plain TCP, no TLS) that accepts mail and keeps it for the test to read.
 * Enough SMTP for nodemailer: EHLO, AUTH PLAIN/LOGIN, MAIL, RCPT, DATA, RSET, QUIT.
 */
export async function startFakeSmtpServer(options: FakeSmtpOptions = {}): Promise<FakeSmtpServer> {
  const messages: ReceivedEmail[] = [];
  const sockets = new Set<Socket>();
  let connections = 0;
  const server = createServer((socket) => {
    connections += 1;
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    socket.setEncoding("utf8");
    const feed = conversation(socket, options, (message) => messages.push(message));
    socket.on("data", feed);
    socket.write(`220 fake.smtp.test ESMTP${CRLF}`);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("fake SMTP server is not listening on TCP");
  return {
    host: "127.0.0.1",
    port: address.port,
    messages,
    connectionCount: () => connections,
    close: () =>
      new Promise((resolve, reject) => {
        for (const socket of sockets) socket.destroy();
        server.close((error) => {
          if (error) reject(error);
          else resolve();
        });
      }),
  };
}
