import type { MailSender } from "@vidcastx/auth/email";
import type { EmailJobData } from "@vidcastx/queue/types";

import { emailQueue } from "@vidcastx/queue";

/** Anything that takes jobs like a BullMQ queue (tests pass their own). */
interface EmailJobQueue {
  add: (name: string, data: EmailJobData) => Promise<unknown>;
}

/**
 * What Better-Auth sends through: each email becomes a job on the `email`
 * queue, and the email worker delivers it with retries. `send` resolves once
 * the job is stored and rejects when Redis cannot take it, so the request
 * fails instead of reporting an email that will never come.
 */
export function queuedMailSender(queue: EmailJobQueue = emailQueue): MailSender {
  return {
    send: async (message) => {
      await queue.add("send", { message });
    },
  };
}
