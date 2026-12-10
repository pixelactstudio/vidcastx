import { z } from "zod";

/** The password form of a protected video. The API checks it; this only stops an empty submit. */
export const UnlockSchema = z.object({
  password: z.string().min(1, "Enter the password").max(128, "That is longer than any password here"),
});
