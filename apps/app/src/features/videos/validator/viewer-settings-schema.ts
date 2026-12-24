import { z } from "zod";

import { AddressListSchema, DomainListSchema } from "#app/lib/list-input";
import { parseStartTime } from "#app/lib/start-time";

/** A switch a video can leave to its organization. */
const Override = z.enum(["inherit", "on", "off"]);
export type Override = z.infer<typeof Override>;

/**
 * The viewer access form of a video. `public` stands for a public video; the others are how a private one
 * is let in. `password` is blank to keep the one already set; a video
 * switching to password access without one needs it typed in.
 */
export function viewerAccessSchema(hasPassword: boolean) {
  return z
    .object({
      access: z.enum(["public", "token", "password", "members"]),
      password: z
        .string()
        .max(128, "Use at most 128 characters")
        .refine((value) => value === "" || value.length >= 4, "Use at least 4 characters"),
      watchPage: Override,
      embed: Override,
      /** Off: the organization's embed domains. */
      ownDomains: z.boolean(),
      embedDomains: DomainListSchema,
      /** Off: the organization's address lists. */
      ownNetworks: z.boolean(),
      ipAllowList: AddressListSchema,
      ipDenyList: AddressListSchema,
    })
    .superRefine((values, context) => {
      if (values.access === "password" && !hasPassword && values.password === "") {
        context.addIssue({ code: "custom", path: ["password"], message: "Set a password to protect the video with" });
      }
    });
}
export type ViewerAccessValues = z.infer<ReturnType<typeof viewerAccessSchema>>;

/** A time typed as `90`, `1:30` or `1m30s`, or blank. */
const OptionalTime = z
  .string()
  .trim()
  .refine((value) => value === "" || parseStartTime(value) !== undefined, "Use a time such as 1:30");

export const CallToActionSchema = z
  .object({
    placement: z.enum(["overlay", "end"]),
    text: z.string().trim().max(140, "Use at most 140 characters"),
    buttonLabel: z.string().trim().min(1, "Enter the button’s label").max(40, "Use at most 40 characters"),
    url: z
      .string()
      .trim()
      .max(2048, "Use at most 2048 characters")
      .refine((value) => /^https?:\/\/\S+$/.test(value), "Use an http:// or https:// link"),
    start: OptionalTime,
    end: OptionalTime,
  })
  .superRefine((values, context) => {
    if (values.placement !== "overlay") return;
    if (values.start === "") context.addIssue({ code: "custom", path: ["start"], message: "Say when it appears" });
    // An end of 0:00 is wrong whenever it appears, so it is said along with the missing start.
    const start = values.start === "" ? 0 : parseStartTime(values.start);
    const end = values.end === "" ? undefined : parseStartTime(values.end);
    if (start !== undefined && end !== undefined && end <= start) {
      context.addIssue({ code: "custom", path: ["end"], message: "End after it appears" });
    }
  });
export type CallToActionValues = z.infer<typeof CallToActionSchema>;
