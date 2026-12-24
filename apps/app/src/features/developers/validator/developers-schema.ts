import { z } from "zod";

import { WEBHOOK_EVENT_TYPES } from "#app/features/developers/constants/webhook-events";
import { selectedFilters } from "#app/features/developers/utils/webhook-form";

const ApiKeyName = z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters");
const AccessLevelSchema = z.enum(["none", "read", "write"]);

/** A new key, or the changes to one: name, what it may do and, for a new key, when it expires. */
export const ApiKeyFormSchema = z
  .object({
    name: ApiKeyName,
    fullAccess: z.boolean(),
    access: z.object({
      videos: AccessLevelSchema,
      uploads: AccessLevelSchema,
      playback: AccessLevelSchema,
      live: AccessLevelSchema,
      webhooks: AccessLevelSchema,
      organization: AccessLevelSchema,
    }),
    lifetime: z.enum(["never", "30", "90", "365"]),
  })
  .refine((values) => values.fullAccess || Object.values(values.access).some((level) => level !== "none"), {
    path: ["access"],
    message: "Give the key access to at least one resource, or full access.",
  });

export type ApiKeyForm = z.infer<typeof ApiKeyFormSchema>;

export const SigningKeyNameSchema = z.object({ name: ApiKeyName });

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
    keptFilters: z.array(z.string()),
  })
  .refine((values) => !values.filterEvents || selectedFilters(values).length > 0, {
    path: ["events"],
    message: "Pick at least one event, or receive every event",
  });
