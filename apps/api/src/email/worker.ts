import type { Job } from "@vidcastx/queue";
import type { EmailJobData } from "@vidcastx/queue/types";

import { isPermanentEmailFailure } from "@vidcastx/auth/email";
import { UnrecoverableError, Worker } from "@vidcastx/queue";
import { QUEUES } from "@vidcastx/queue/types";
import { redis } from "@vidcastx/redis";

import { mailer } from "./mailer";

/** Thrown when the provider refused the message for good: BullMQ then stops retrying. */
export class EmailRejectedError extends UnrecoverableError {
  constructor(subject: string, cause: unknown) {
    super(`The email "${subject}" was refused and will not be retried`);
    this.name = "EmailRejectedError";
    this.cause = cause;
  }
}

async function deliver(job: Job<EmailJobData>): Promise<string | null> {
  const { message } = job.data;
  try {
    const { messageId } = await mailer().send(message);
    return messageId;
  } catch (error) {
    if (isPermanentEmailFailure(error)) throw new EmailRejectedError(message.subject, error);
    throw error;
  }
}

function isFinalFailure(job: Job<EmailJobData> | undefined, error: Error): boolean {
  if (error instanceof UnrecoverableError) return true;
  return job !== undefined && job.attemptsMade >= (job.opts.attempts ?? 1);
}

/**
 * The email worker. It runs inside the API process; `index.ts` starts it and
 * drains it on shutdown. Every failure is logged with the subject (never the
 * recipient or the body, which holds the one-time link); the last one says
 * the email was given up on.
 */
export function createEmailWorker({
  queueName = QUEUES.EMAIL,
  concurrency = 5,
}: { queueName?: string; concurrency?: number } = {}): Worker<EmailJobData> {
  const worker = new Worker<EmailJobData>(queueName, deliver, { connection: redis, concurrency });
  worker.on("failed", (job, error) => {
    const subject = job?.data.message.subject ?? "?";
    const attempt = String(job?.attemptsMade ?? "?");
    if (isFinalFailure(job, error)) {
      console.error(`[email] gave up on "${subject}" after attempt ${attempt} (job ${job?.id ?? "?"})`, error);
      return;
    }
    console.warn(`[email] attempt ${attempt} to send "${subject}" failed; retrying`, error);
  });
  worker.on("error", (error) => {
    console.error("[email] Worker error", error);
  });
  return worker;
}
