import { t } from "elysia";

import { EMAIL_PROVIDERS } from "@vidcastx/auth/email";

export const TestEmailResponse = t.Object({
  /** How mail leaves this instance (`log`: not configured, nothing is sent). */
  provider: t.UnionEnum([...EMAIL_PROVIDERS]),
  /** Whether the provider accepted the message. Always false in log mode. */
  delivered: t.Boolean(),
  /** The provider's ID for the message, to look it up in its logs. */
  messageId: t.Nullable(t.String()),
  /** The address the test went to: the caller's own. */
  to: t.String(),
});

export const ErrorResponse = t.Object({ error: t.String() });
