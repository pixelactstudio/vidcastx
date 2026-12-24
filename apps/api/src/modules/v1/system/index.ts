import { accessControl } from "@server/auth";
import { isInstanceAdmin } from "@server/auth/instance-admin";
import { mailer } from "@server/email/mailer";
import { operation } from "@server/openapi/operation";
import { Elysia } from "elysia";

import { systemDetails } from "./details";
import { ErrorResponse, SystemStatusResponse, TestEmailResponse } from "./model";
import { SystemService } from "./service";
import { systemStatus } from "./status";

/** Checks of the instance's own setup, for organization owners signed in to the web app. */
export const systemController = new Elysia({
  prefix: "/system",
  name: "system-controller",
})
  .use(accessControl)
  .guard({ principal: true })

  .get(
    "/status",
    async function getSystemStatus({ principal, status }) {
      if (principal.role !== "owner")
        return status(403, { error: "Only an organization owner can see the system status" });
      const [current, details] = await Promise.all([
        systemStatus(),
        isInstanceAdmin(principal.userId).then((admin) => (admin ? systemDetails() : null)),
      ]);
      return { ...current, details };
    },
    {
      detail: operation("System", "Get the system status", {
        description:
          "What this server runs and how it is doing, for organization owners: the release, whether PostgreSQL, Redis and object storage answer, every job queue with its connected workers, which optional services are configured (AI, email, live, CDN delivery, webhooks, MCP, URL import), and a list of issues worst first, each with the docs page that explains the fix. Instance administrators (`INSTANCE_ADMIN_EMAILS`) also get `details`: uptime, versions, latencies and hosts, never a credential.",
      }),
      response: { 200: SystemStatusResponse, 401: ErrorResponse, 403: ErrorResponse },
    },
  )

  .post(
    "/test-email",
    async function sendTestEmail({ principal, status }) {
      if (principal.role !== "owner") return status(403, { error: "Only an organization owner can send a test email" });
      if (principal.userId === null)
        return status(403, { error: "API keys cannot send a test email; sign in instead" });
      const outcome = await SystemService.sendTestEmail(mailer(), principal.userId);
      if (!outcome.ok) return status(502, { error: outcome.error });
      return { provider: outcome.provider, delivered: outcome.delivered, messageId: outcome.messageId, to: outcome.to };
    },
    {
      requireSession: true,
      detail: operation("System", "Send a test email", {
        auth: "session",
        description:
          "Sends a test email to the signed-in owner's own address through the configured provider and returns " +
          "its answer. A refusal answers 502 with the provider's error text. In log mode nothing is sent and " +
          "`delivered` is false.",
      }),
      response: { 200: TestEmailResponse, 401: ErrorResponse, 403: ErrorResponse, 502: ErrorResponse },
    },
  );
