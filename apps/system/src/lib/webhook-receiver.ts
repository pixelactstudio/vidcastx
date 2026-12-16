import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { urls } from "../config.ts";
import { parseJson, waitFor } from "./http.ts";

const DeliverySchema = z.object({ body: z.string(), signature: z.string().nullable() });
const EventSchema = z.object({
  id: z.string(),
  type: z.string(),
  data: z.object({ id: z.string() }).loose(),
});

export interface ReceivedEvent {
  /** The raw request body, exactly as the API sent it. */
  body: string;
  /** The `Vidcastx-Signature` header. */
  signature: string | null;
  event: z.infer<typeof EventSchema>;
}

async function received(): Promise<ReceivedEvent[]> {
  const deliveries = await parseJson(
    await fetch(`${urls.fakes}/received`),
    z.array(DeliverySchema),
    "read the webhook receiver",
  );
  return deliveries.flatMap((delivery) => {
    const event = EventSchema.safeParse(JSON.parse(delivery.body));
    return event.success ? [{ ...delivery, event: event.data }] : [];
  });
}

/** Waits until the receiver has an event of `type` about `subjectId` (a video id). */
export async function waitForEvent(type: string, subjectId: string, timeoutMs = 60_000): Promise<ReceivedEvent> {
  return waitFor(`the ${type} webhook for ${subjectId}`, timeoutMs, async () => {
    const events = await received();
    return events.find(({ event }) => event.type === type && event.data.id === subjectId) ?? null;
  });
}

/**
 * Checks a `Vidcastx-Signature` header the way the webhook docs tell receivers to:
 * `t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`, at most five minutes old.
 */
export function signatureIsValid(secret: string, body: string, header: string): boolean {
  const parts = new Map<string, string>();
  for (const part of header.split(",")) {
    const [key, value] = part.split("=", 2);
    if (key !== undefined && value !== undefined) parts.set(key.trim(), value.trim());
  }
  const timestamp = parts.get("t");
  const signature = parts.get("v1");
  if (!timestamp || !signature || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest();
  return timingSafeEqual(expected, Buffer.from(signature, "hex"));
}
