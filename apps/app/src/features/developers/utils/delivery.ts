import type { Step } from "#app/components/steps";
import type { WebhookDelivery } from "#app/features/developers/api/webhook-queries";
import { env } from "#app/env";
import { formatWhen } from "#app/lib/format";

export const DELIVERY_STATUS_NAMES = { pending: "Pending", succeeded: "Delivered", failed: "Failed" } as const;

type Attempted = Pick<WebhookDelivery, "status" | "attemptCount" | "nextAttemptAt">;
type Answered = Pick<WebhookDelivery, "lastResponseCode" | "lastError" | "attemptCount">;

/** What a delivery's event was about, as the log names it. */
export function subjectName({ eventType, subject }: Pick<WebhookDelivery, "eventType" | "subject">): string {
  if (eventType === "webhook.test") return "Test event";
  return subject?.title ?? subject?.id ?? "";
}

/** `500`, `No answer` when the receiver never replied, a dash before the first attempt. */
export function responseLabel(delivery: Pick<Answered, "lastResponseCode" | "attemptCount">): string {
  if (delivery.lastResponseCode !== null) return String(delivery.lastResponseCode);
  return delivery.attemptCount > 0 ? "No answer" : "–";
}

/** `9 of 31` while it can still fail; once it arrived, the attempts it took. */
export function attemptsLabel({ status, attemptCount }: Attempted, maxAttempts: number): string {
  return status === "succeeded" ? String(attemptCount) : `${String(attemptCount)} of ${String(maxAttempts)}`;
}

/** The second line of a delivery's answer: when it is tried again, or that it was given up early. */
export function attemptNote(delivery: Attempted, maxAttempts: number, now = new Date()): string | undefined {
  if (delivery.status === "failed") return delivery.attemptCount < maxAttempts ? "Stopped early" : undefined;
  if (delivery.status !== "pending" || !delivery.nextAttemptAt) return undefined;
  const which = delivery.attemptCount + 1 >= maxAttempts ? "Final" : "Next";
  return `${which} attempt ${formatWhen(delivery.nextAttemptAt, now)}`;
}

/** `at 2:23 PM`, `tomorrow at 11:23 AM`, `on Dec 11 at 9:00 AM`. */
function atTime(value: Date | string, now: Date): string {
  const at = new Date(value);
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (at.toDateString() === now.toDateString()) return `at ${time}`;
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  if (at.toDateString() === tomorrow.toDateString()) return `tomorrow at ${time}`;
  return `on ${at.toLocaleDateString("en-US", { month: "short", day: "numeric" })} at ${time}`;
}

/** What the last attempt got back, as a sentence. */
function lastAnswer({ lastResponseCode, lastError }: Answered): string {
  if (lastResponseCode !== null) return `The last one got HTTP ${String(lastResponseCode)}.`;
  return lastError?.includes("Timeout")
    ? "The endpoint did not answer within 10 seconds."
    : "The endpoint did not answer.";
}

/** The wait doubles from 30 seconds and stops growing at an hour (`@vidcastx/queue` webhooks). */
function waitAfter(attempt: number): string {
  return 30 * 2 ** (attempt - 1) >= 3600 ? "After that once an hour." : "After that with longer waits, up to an hour.";
}

const FINAL_TEXT = "If it fails too, the delivery is marked as failed. You can still resend it then.";

interface StepsContext {
  maxAttempts: number;
  endpointEnabled: boolean;
  /** The delivery is a resend: its event is older than it. */
  sentAgain: boolean;
  now: Date;
}

function arrivedStep(delivery: WebhookDelivery, now: Date): Step {
  const which = delivery.attemptCount === 1 ? "on the first attempt" : `on attempt ${String(delivery.attemptCount)}`;
  const when = delivery.deliveredAt ? `, ${formatWhen(delivery.deliveredAt, now)}` : "";
  return {
    title: `Delivered ${which}${when}`,
    text:
      delivery.lastResponseCode === null
        ? undefined
        : `The endpoint answered with HTTP ${String(delivery.lastResponseCode)}.`,
    state: "done",
  };
}

function givenUpStep(delivery: WebhookDelivery, { maxAttempts, endpointEnabled }: StepsContext): Step {
  const count = delivery.attemptCount;
  if (count >= maxAttempts) {
    return {
      title: `${String(count)} attempts in 24 hours, none delivered`,
      text: `${lastAnswer(delivery)} ${env.VITE_PRODUCT_NAME} has stopped trying. Fix the endpoint, then resend.`,
      state: "failed",
    };
  }
  return {
    title: `Stopped after ${String(count)} ${count === 1 ? "attempt" : "attempts"}`,
    text: endpointEnabled
      ? `${lastAnswer(delivery)} ${env.VITE_PRODUCT_NAME} did not try again. Resend it to try once more.`
      : `The endpoint was turned off, so ${env.VITE_PRODUCT_NAME} did not try again. Turn it on, then resend.`,
    state: "failed",
  };
}

function waitingSteps(delivery: WebhookDelivery, { maxAttempts, now }: StepsContext): Step[] {
  const count = delivery.attemptCount;
  const steps: Step[] = [];
  if (count > 0) {
    const title = count === 1 ? "1 attempt, not delivered" : `${String(count)} attempts, none delivered`;
    steps.push({ title, text: lastAnswer(delivery), state: "failed" });
  }
  if (!delivery.nextAttemptAt) return [...steps, { title: "Waiting for the first attempt", state: "current" }];
  const next = count + 1;
  if (next >= maxAttempts) {
    const title = `Final attempt ${atTime(delivery.nextAttemptAt, now)}`;
    return [...steps, { title, text: FINAL_TEXT, state: "current" }];
  }
  steps.push({
    title: `Next attempt ${atTime(delivery.nextAttemptAt, now)}`,
    text: waitAfter(next),
    state: "current",
  });
  if (delivery.finalAttemptAt) {
    const title = `Final attempt ${atTime(delivery.finalAttemptAt, now)}`;
    steps.push({ title, text: FINAL_TEXT, state: "waiting" });
  }
  return steps;
}

/** How one delivery went and what comes next, from the event on. */
export function deliverySteps(delivery: WebhookDelivery, context: StepsContext): Step[] {
  const start = context.sentAgain ? "Sent again" : "Event created";
  const first: Step = { title: `${start}, ${formatWhen(delivery.createdAt, context.now)}`, state: "done" };
  if (delivery.status === "succeeded") return [first, arrivedStep(delivery, context.now)];
  if (delivery.status === "failed") return [first, givenUpStep(delivery, context)];
  return [first, ...waitingSteps(delivery, context)];
}
