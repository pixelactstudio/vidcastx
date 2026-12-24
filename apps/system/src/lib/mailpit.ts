import { z } from "zod";

import { urls } from "../config.ts";
import { parseJson, waitFor } from "./http.ts";

const MessageSummarySchema = z.object({
  ID: z.string(),
  Subject: z.string(),
  To: z.array(z.object({ Address: z.string() })),
});
const MessageListSchema = z.object({ messages: z.array(MessageSummarySchema) });
const MessageSchema = z.object({ Subject: z.string(), Text: z.string(), HTML: z.string() });

export type Email = z.infer<typeof MessageSchema>;

/** Waits for an email to `to` to reach Mailpit, the stack's mail catcher, and returns it. */
export async function waitForEmail(to: string, timeoutMs = 60_000): Promise<Email> {
  const summary = await waitFor(`an email to ${to}`, timeoutMs, async () => {
    const list = await parseJson(
      await fetch(`${urls.mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`),
      MessageListSchema,
      "search Mailpit",
    );
    return list.messages.at(0) ?? null;
  });
  return parseJson(await fetch(`${urls.mailpit}/api/v1/message/${summary.ID}`), MessageSchema, "read the email");
}

/** The first link in an email's text that starts with `prefix`. */
export function linkIn(email: Email, prefix: string): string {
  const link = (email.Text + email.HTML).match(/https?:\/\/[^\s"'<>]+/g)?.find((url) => url.startsWith(prefix));
  if (!link) throw new Error(`no link to ${prefix} in "${email.Subject}":\n${email.Text}`);
  return link.replaceAll("&amp;", "&");
}
