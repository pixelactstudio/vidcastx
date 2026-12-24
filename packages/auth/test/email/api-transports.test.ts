import { describe, expect, it } from "vitest";

import type { ApiTransportSettings, MailMessage, Mailbox } from "../../src/email";
import { createMailer, EmailProviderError, isPermanentEmailFailure, resolveEmailSettings } from "../../src/email";

const MESSAGE: MailMessage = {
  to: "ada@example.com",
  subject: "Verify your email",
  text: "Open https://example.com/verify?token=t",
  html: "<p>hi</p>",
};
const FROM: Mailbox = { name: "Vidcastx", address: "no-reply@videos.test" };
const REPLY_TO: Mailbox = { name: null, address: "support@videos.test" };

interface RecordedRequest {
  url: string;
  method: string;
  headers: Headers;
  body: string;
}

/** A fetch that records each request and answers with the given responses in turn. */
function fakeFetch(...responses: Response[]) {
  const requests: RecordedRequest[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    requests.push({
      url: request.url,
      method: request.method,
      headers: request.headers,
      body: await request.text(),
    });
    const response = responses.shift();
    if (!response) throw new TypeError("fetch failed");
    return response;
  };
  return { fetch, requests };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return Response.json(body, { status, headers });
}

function mailerFor(transport: ApiTransportSettings, fetch: typeof globalThis.fetch, replyTo: Mailbox | null = null) {
  return createMailer({ transport, from: FROM, replyTo, logMessageBodies: false }, { fetch });
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

describe("Resend", () => {
  const transport: ApiTransportSettings = {
    provider: "resend",
    apiKey: "re_key",
    baseUrl: "https://api.resend.com",
    domain: null,
  };

  it("posts the message as JSON with the key as a bearer token and returns the message ID", async () => {
    const fake = fakeFetch(json(200, { id: "msg_1" }));
    const mailer = mailerFor(transport, fake.fetch, REPLY_TO);

    expect(mailer.mode).toBe("resend");
    expect(await mailer.send(MESSAGE)).toEqual({ messageId: "msg_1" });

    const [request] = fake.requests;
    expect(request?.url).toBe("https://api.resend.com/emails");
    expect(request?.method).toBe("POST");
    expect(request?.headers.get("authorization")).toBe("Bearer re_key");
    expect(JSON.parse(request?.body ?? "")).toEqual({
      from: "Vidcastx <no-reply@videos.test>",
      to: ["ada@example.com"],
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      html: MESSAGE.html,
      reply_to: "support@videos.test",
    });
  });

  it("rejects with the provider's status and message when it refuses", async () => {
    const fake = fakeFetch(json(403, { name: "validation_error", message: "The domain is not verified" }));
    const failure = await failureOf(mailerFor(transport, fake.fetch).send(MESSAGE));

    expect(failure).toBeInstanceOf(EmailProviderError);
    expect(failure).toMatchObject({ provider: "resend", status: 403 });
    expect(String(failure)).toContain("The domain is not verified");
    expect(isPermanentEmailFailure(failure)).toBe(true);
  });

  it("treats rate limits and server errors as worth retrying", async () => {
    const limited = await failureOf(mailerFor(transport, fakeFetch(json(429, {})).fetch).send(MESSAGE));
    const broken = await failureOf(mailerFor(transport, fakeFetch(json(502, {})).fetch).send(MESSAGE));
    const offline = await failureOf(mailerFor(transport, fakeFetch().fetch).send(MESSAGE));

    expect(isPermanentEmailFailure(limited)).toBe(false);
    expect(isPermanentEmailFailure(broken)).toBe(false);
    expect(isPermanentEmailFailure(offline)).toBe(false);
  });
});

describe("Postmark", () => {
  const transport: ApiTransportSettings = {
    provider: "postmark",
    apiKey: "pm-token",
    baseUrl: "https://api.postmarkapp.com",
    domain: null,
  };

  it("posts to /email with the server token header", async () => {
    const fake = fakeFetch(json(200, { ErrorCode: 0, MessageID: "pm-1", Message: "OK" }));

    expect(await mailerFor(transport, fake.fetch, REPLY_TO).send(MESSAGE)).toEqual({ messageId: "pm-1" });

    const [request] = fake.requests;
    expect(request?.url).toBe("https://api.postmarkapp.com/email");
    expect(request?.headers.get("x-postmark-server-token")).toBe("pm-token");
    expect(JSON.parse(request?.body ?? "")).toEqual({
      From: "Vidcastx <no-reply@videos.test>",
      To: "ada@example.com",
      Subject: MESSAGE.subject,
      TextBody: MESSAGE.text,
      HtmlBody: MESSAGE.html,
      ReplyTo: "support@videos.test",
      MessageStream: "outbound",
    });
  });

  it("rejects an inactive recipient for good", async () => {
    const fake = fakeFetch(
      json(422, { ErrorCode: 406, Message: "You tried to send to a recipient that has been marked as inactive." }),
    );
    const failure = await failureOf(mailerFor(transport, fake.fetch).send(MESSAGE));

    expect(String(failure)).toContain("marked as inactive");
    expect(isPermanentEmailFailure(failure)).toBe(true);
  });
});

describe("SendGrid", () => {
  const transport: ApiTransportSettings = {
    provider: "sendgrid",
    apiKey: "SG.key",
    baseUrl: "https://api.sendgrid.com",
    domain: null,
  };

  it("posts to /v3/mail/send and reads the message ID from the header", async () => {
    const fake = fakeFetch(new Response(null, { status: 202, headers: { "x-message-id": "sg-1" } }));

    expect(await mailerFor(transport, fake.fetch, REPLY_TO).send(MESSAGE)).toEqual({ messageId: "sg-1" });

    const [request] = fake.requests;
    expect(request?.url).toBe("https://api.sendgrid.com/v3/mail/send");
    expect(request?.headers.get("authorization")).toBe("Bearer SG.key");
    expect(JSON.parse(request?.body ?? "")).toEqual({
      personalizations: [{ to: [{ email: "ada@example.com" }] }],
      from: { email: "no-reply@videos.test", name: "Vidcastx" },
      reply_to: { email: "support@videos.test" },
      subject: MESSAGE.subject,
      content: [
        { type: "text/plain", value: MESSAGE.text },
        { type: "text/html", value: MESSAGE.html },
      ],
    });
  });
});

describe("Mailgun", () => {
  const transport: ApiTransportSettings = {
    provider: "mailgun",
    apiKey: "mg-key",
    baseUrl: "https://api.eu.mailgun.net",
    domain: "mg.videos.test",
  };

  it("posts a form to the domain's messages endpoint with basic auth", async () => {
    const fake = fakeFetch(json(200, { id: "<mg-1@mg.videos.test>", message: "Queued. Thank you." }));

    expect(await mailerFor(transport, fake.fetch, REPLY_TO).send(MESSAGE)).toEqual({
      messageId: "<mg-1@mg.videos.test>",
    });

    const [request] = fake.requests;
    expect(request?.url).toBe("https://api.eu.mailgun.net/v3/mg.videos.test/messages");
    expect(request?.headers.get("authorization")).toBe(`Basic ${btoa("api:mg-key")}`);
    const form = new URLSearchParams(request?.body);
    expect(Object.fromEntries(form)).toEqual({
      from: "Vidcastx <no-reply@videos.test>",
      to: "ada@example.com",
      subject: MESSAGE.subject,
      text: MESSAGE.text,
      html: MESSAGE.html,
      "h:Reply-To": "support@videos.test",
    });
  });
});

describe("choosing the provider from the environment", () => {
  const sending = { EMAIL_FROM: "Vidcastx <no-reply@videos.test>" };

  it("uses SMTP when only SMTP_HOST is set, and logs when nothing is", () => {
    expect(resolveEmailSettings({ ...sending, SMTP_HOST: "smtp.videos.test" }).transport.provider).toBe("smtp");
    expect(resolveEmailSettings({}).transport.provider).toBe("log");
  });

  it("picks an API provider with its key and default endpoint", () => {
    const settings = resolveEmailSettings({ ...sending, EMAIL_PROVIDER: "postmark", EMAIL_API_KEY: "pm-token" });
    expect(settings.transport).toEqual({
      provider: "postmark",
      apiKey: "pm-token",
      baseUrl: "https://api.postmarkapp.com",
      domain: null,
    });
    expect(settings.verificationRequired).toBe(true);
  });

  it("lets EMAIL_API_BASE_URL point Mailgun at its EU region", () => {
    const settings = resolveEmailSettings({
      ...sending,
      EMAIL_PROVIDER: "mailgun",
      EMAIL_API_KEY: "mg-key",
      EMAIL_API_BASE_URL: "https://api.eu.mailgun.net/",
      MAILGUN_DOMAIN: "mg.videos.test",
    });
    expect(settings.transport).toEqual({
      provider: "mailgun",
      apiKey: "mg-key",
      baseUrl: "https://api.eu.mailgun.net",
      domain: "mg.videos.test",
    });
  });

  it("refuses an API provider without a key, Mailgun without a domain and SMTP without a host", () => {
    expect(() => resolveEmailSettings({ ...sending, EMAIL_PROVIDER: "resend" })).toThrow("EMAIL_API_KEY");
    expect(() => resolveEmailSettings({ ...sending, EMAIL_PROVIDER: "mailgun", EMAIL_API_KEY: "k" })).toThrow(
      "MAILGUN_DOMAIN",
    );
    expect(() => resolveEmailSettings({ ...sending, EMAIL_PROVIDER: "smtp" })).toThrow("SMTP_HOST");
  });
});

describe("checking the key without sending (CFGP-05)", () => {
  const base = { baseUrl: "https://api.test", domain: null };

  it("reads Postmark's server, SendGrid's scopes and Mailgun's domain", async () => {
    const cases: { transport: ApiTransportSettings; url: string; header: string; value: string }[] = [
      {
        transport: { ...base, provider: "postmark", apiKey: "pm" },
        url: "https://api.test/server",
        header: "x-postmark-server-token",
        value: "pm",
      },
      {
        transport: { ...base, provider: "sendgrid", apiKey: "sg" },
        url: "https://api.test/v3/scopes",
        header: "authorization",
        value: "Bearer sg",
      },
      {
        transport: { ...base, provider: "mailgun", apiKey: "mg", domain: "mg.videos.test" },
        url: "https://api.test/v3/domains/mg.videos.test",
        header: "authorization",
        value: `Basic ${btoa("api:mg")}`,
      },
    ];

    for (const { transport, url, header, value } of cases) {
      const fake = fakeFetch(json(200, {}));
      expect(await mailerFor(transport, fake.fetch).verify()).toBe("verified");
      expect(fake.requests[0]).toMatchObject({ url, method: "GET" });
      expect(fake.requests[0]?.headers.get(header)).toBe(value);
    }
  });

  it("skips Resend, whose sending keys can read nothing", async () => {
    const fake = fakeFetch();
    const transport: ApiTransportSettings = { ...base, provider: "resend", apiKey: "re" };
    expect(await mailerFor(transport, fake.fetch).verify()).toBe("skipped");
    expect(fake.requests).toEqual([]);
  });

  it("rejects with the provider's answer when the key is wrong", async () => {
    const fake = fakeFetch(
      json(401, { errors: [{ message: "authorization grant is invalid" }, { message: "expired" }] }),
    );
    const transport: ApiTransportSettings = { ...base, provider: "sendgrid", apiKey: "bad" };

    const failure = await failureOf(mailerFor(transport, fake.fetch).verify());

    expect(String(failure)).toContain("authorization grant is invalid; expired");
  });
});

describe("reading a refusal", () => {
  const transport: ApiTransportSettings = {
    provider: "mailgun",
    apiKey: "k",
    baseUrl: "https://api.test",
    domain: "d",
  };

  it("quotes a plain-text body, and says when there is none", async () => {
    const text = await failureOf(
      mailerFor(transport, fakeFetch(new Response("Forbidden", { status: 401 })).fetch).send(MESSAGE),
    );
    const empty = await failureOf(
      mailerFor(transport, fakeFetch(new Response(null, { status: 500 })).fetch).send(MESSAGE),
    );
    const shapeless = await failureOf(mailerFor(transport, fakeFetch(json(400, { code: 7 })).fetch).send(MESSAGE));

    expect(String(text)).toContain("HTTP 401): Forbidden");
    expect(String(empty)).toContain("no details in the response");
    expect(String(shapeless)).toContain("no details in the response");
  });

  it("refuses Mailgun without a domain before calling it", async () => {
    const fake = fakeFetch();
    await expect(mailerFor({ ...transport, domain: null }, fake.fetch).send(MESSAGE)).rejects.toThrow("MAILGUN_DOMAIN");
    expect(fake.requests).toEqual([]);
  });

  it("answers null for a message ID the provider did not return", async () => {
    const fake = fakeFetch(json(200, { message: "Queued" }));
    expect(await mailerFor(transport, fake.fetch).send(MESSAGE)).toEqual({ messageId: null });
  });
});
