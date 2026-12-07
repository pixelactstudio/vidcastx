import { z } from "zod";

import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";

export const ApiKeyNameSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
});

export const WebhookFormSchema = z
  .object({
    url: z
      .string()
      .trim()
      .min(1, "Enter the URL to send events to")
      .max(2048, "Use at most 2048 characters")
      .pipe(z.url({ protocol: /^https?$/, error: "Enter a full URL starting with https://" })),
    description: z.string().trim().max(500, "Use at most 500 characters"),
    enabled: z.boolean(),
    filterEvents: z.boolean(),
    events: z.array(z.enum(WEBHOOK_EVENT_TYPES)),
  })
  .refine((values) => !values.filterEvents || values.events.length > 0, {
    path: ["events"],
    message: "Pick at least one event, or receive every event",
  });
