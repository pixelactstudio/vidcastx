import type { Mailer, MailMessage } from "@vidcastx/auth/email";
import type { Job } from "@vidcastx/queue";
import type { EmailJobData } from "@vidcastx/queue/types";
import type { MockInstance } from "vitest";
import { mailer as activeMailer, setMailer } from "@server/email/mailer";
import { queuedMailSender } from "@server/email/sender";
import { verifyEmailTransport } from "@server/email/verify";
import { createEmailWorker } from "@server/email/worker";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { EmailProviderError } from "@vidcastx/auth/email";
import { generateId } from "@vidcastx/database/utils/id";
import { Queue, QueueEvents } from "@vidcastx/queue";
import { redis } from "@vidcastx/redis";

const MESSAGE: MailMessage = {
  to: "ada@example.com",
  subject: "Reset your Vidcastx password",
  text: "https://app.example.com/reset/secret-token",
  html: "<p>reset</p>",
};

/** A provider that answers each send with the next outcome: a message ID, or an error to throw. */
function scriptedMailer(...outcomes: (string | Error)[]): Mailer & { sent: MailMessage[] } {
  const sent: MailMessage[] = [];
  return {
    mode: "resend",
    sent,
    send: (message) => {
      sent.push(message);
      const outcome = outcomes.shift() ?? "msg_default";
      return typeof outcome === "string" ? Promise.resolve({ messageId: outcome }) : Promise.reject(outcome);
    },
    verify: () => Promise.resolve("skipped"),
  };
}

const original = activeMailer();
let error: MockInstance<Console["error"]>;
let warn: MockInstance<Console["warn"]>;

beforeEach(() => {
  error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  setMailer(original);
  error.mockRestore();
  warn.mockRestore();
});

describe("the email queue (CFGP-03)", () => {
  const queueName = `email-test-${generateId()}`;
  let queue: Queue<EmailJobData>;
  let events: QueueEvents;
  let worker: ReturnType<typeof createEmailWorker>;

  beforeAll(async () => {
    queue = new Queue<EmailJobData>(queueName, { connection: redis });
    events = new QueueEvents(queueName, { connection: redis.duplicate() });
    worker = createEmailWorker({ queueName });
    await Promise.all([events.waitUntilReady(), worker.waitUntilReady()]);
  });
  afterAll(async () => {
    await worker.close();
    await events.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });

  it("queues what Better-Auth sends, and the worker delivers it", async () => {
    const provider = scriptedMailer("msg_1");
    setMailer(provider);
    const jobs: Job<EmailJobData>[] = [];
    const sender = queuedMailSender({
      add: async (name, data) => {
        jobs.push(await queue.add(name, data, { attempts: 3, backoff: { type: "fixed", delay: 10 } }));
      },
    });

    await sender.send(MESSAGE);
    const [job] = jobs;
    if (!job) throw new Error("no job was queued");
    expect(await job.waitUntilFinished(events, 10_000)).toBe("msg_1");
    expect(provider.sent).toEqual([MESSAGE]);
  });

  it("retries after a network error or a provider outage until the provider accepts", async () => {
    const provider = scriptedMailer(
      new TypeError("fetch failed"),
      new EmailProviderError("resend", 503, "busy"),
      "msg_3",
    );
    setMailer(provider);

    const job = await queue.add("send", { message: MESSAGE }, { attempts: 5, backoff: { type: "fixed", delay: 10 } });

    expect(await job.waitUntilFinished(events, 10_000)).toBe("msg_3");
    expect(provider.sent).toHaveLength(3);
  });

  it("stops at once when the provider refuses the message for good, and logs the subject only", async () => {
    const provider = scriptedMailer(new EmailProviderError("resend", 422, "The domain is not verified"));
    setMailer(provider);

    const job = await queue.add("send", { message: MESSAGE }, { attempts: 5, backoff: { type: "fixed", delay: 10 } });
    const finished = await job.waitUntilFinished(events, 10_000).then(
      () => "completed",
      (failure: unknown) => failure,
    );

    expect(finished).toBeInstanceOf(Error);
    expect(provider.sent).toHaveLength(1);
    await vi.waitFor(() => {
      expect(error).toHaveBeenCalled();
    });
    const logged = error.mock.calls.map((call) => String(call[0])).join("\n");
    expect(logged).toContain('gave up on "Reset your Vidcastx password"');
    expect(logged).not.toContain("ada@example.com");
    expect(logged).not.toContain("secret-token");
  });

  it("makes the caller fail when the queue cannot take the email", async () => {
    const sender = queuedMailSender({ add: () => Promise.reject(new Error("Connection is closed.")) });
    await expect(sender.send(MESSAGE)).rejects.toThrow("Connection is closed.");
  });
});

describe("the check at startup (CFGP-05)", () => {
  it("says log mode sends nothing", async () => {
    expect(await verifyEmailTransport(scriptedMailer())).toBe("skipped");
    const logMailer: Mailer = { ...scriptedMailer(), mode: "log" };
    expect(await verifyEmailTransport(logMailer)).toBe("skipped");
    expect(warn.mock.calls.map((call) => String(call[0])).join("\n")).toContain("log mode");
  });

  it("reports wrong credentials without stopping the API", async () => {
    const broken: Mailer = {
      ...scriptedMailer(),
      mode: "smtp",
      verify: () =>
        Promise.reject(Object.assign(new Error("Invalid login: 535 Authentication failed"), { responseCode: 535 })),
    };

    expect(await verifyEmailTransport(broken)).toBe("failed");
    expect(error.mock.calls[0]?.[0]).toContain("Sending through smtp will fail");
  });

  it("says when the credentials were checked", async () => {
    const working: Mailer = { ...scriptedMailer(), mode: "postmark", verify: () => Promise.resolve("verified") };
    expect(await verifyEmailTransport(working)).toBe("verified");
    expect(warn.mock.calls.map((call) => String(call[0])).join("\n")).toContain(
      "postmark: connection and credentials OK",
    );
  });
});
