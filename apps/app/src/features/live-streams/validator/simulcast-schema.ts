import { z } from "zod";

/** The simulcast target form. Editing keeps the stored key unless a new one is typed (`keepKey`). */
export const SimulcastTargetFormSchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(100, "Use at most 100 characters"),
    url: z
      .string()
      .trim()
      .min(1, "Enter the platform's server address")
      .max(2048, "Use at most 2048 characters")
      .pipe(z.url({ protocol: /^rtmps?$/, error: "Enter a server address that starts with rtmp:// or rtmps://" })),
    streamKey: z.string().trim().max(512, "Use at most 512 characters"),
    enabled: z.boolean(),
    keepKey: z.boolean(),
  })
  .refine((values) => values.keepKey || values.streamKey !== "", {
    path: ["streamKey"],
    message: "Enter the stream key",
  });

export type SimulcastTargetFormValues = z.input<typeof SimulcastTargetFormSchema>;
