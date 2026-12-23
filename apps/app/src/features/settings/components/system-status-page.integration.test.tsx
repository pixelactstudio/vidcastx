// @vitest-environment jsdom
import { screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { SystemStatusPage } from "#app/features/settings/components/system-status-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { systemStatus } from "#app/test/fixtures";
import { renderInApp } from "#app/test/render";

describe("System page (WEB-32)", () => {
  test("says everything works on a healthy server and lists the queues", async () => {
    installFakeApi().on("GET", "/api/v1/system/status", reply(systemStatus()));
    await renderInApp(<SystemStatusPage />);

    expect(await screen.findByText("Everything is working")).toBeVisible();
    expect(screen.getByText("1.4.0")).toBeVisible();
    expect(screen.getByText("abcdef1")).toBeVisible();
    const transcoding = within(screen.getByRole("row", { name: /Transcoding/ }));
    expect(transcoding.getByText("2")).toBeVisible();
  });

  test("shows versions and uptime to an instance administrator", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/system/status",
      reply(
        systemStatus({
          details: {
            uptimeSeconds: 12 * 86_400,
            postgres: { latencyMs: 2, version: "16.4", vectorVersion: "0.8.0", host: "db:5432" },
            redis: { latencyMs: 1, version: "7.4.1", usedMemoryBytes: 38 * 1024 ** 2, host: "redis:6379" },
            storage: { latencyMs: 18, host: "minio:9000", bucket: "vidcastx" },
            smtpHost: "smtp.example.com:587",
            workers: {},
          },
        }),
      ),
    );
    await renderInApp(<SystemStatusPage />);

    expect(await screen.findByText("16.4 · pgvector 0.8.0 · db:5432 · 2 ms")).toBeVisible();
    expect(screen.getByText("7.4.1 · 38.0 MB used · redis:6379 · 1 ms")).toBeVisible();
    expect(screen.getByText(/Up 12 days/)).toBeVisible();
    expect(screen.getByText("smtp.example.com:587")).toBeVisible();
  });

  test("lists the issues worst first, with what is down", async () => {
    installFakeApi().on(
      "GET",
      "/api/v1/system/status",
      reply(
        systemStatus({
          checks: { postgres: "up", redis: "up", storage: "down" },
          services: {
            ...systemStatus().services,
            email: { provider: "log", delivering: false },
          },
          issues: [
            {
              id: "storage-down",
              severity: "error",
              message: "Object storage does not answer.",
              docsPath: "/docs/self-hosting/storage",
            },
            {
              id: "email-off",
              severity: "warning",
              message: "Email is not configured.",
              docsPath: "/docs/self-hosting/email",
            },
          ],
        }),
      ),
    );
    await renderInApp(<SystemStatusPage />);

    const issues = within(await screen.findByRole("list", { name: "Issues" }));
    expect(issues.getAllByRole("listitem").map((item) => item.textContent)).toEqual([
      expect.stringContaining("Object storage does not answer"),
      expect.stringContaining("Email is not configured"),
    ]);
    expect(screen.getByText("Down")).toBeVisible();
    expect(screen.getByText("Log only")).toBeVisible();
  });

  test("shows the reason when the check fails", async () => {
    installFakeApi().on("GET", "/api/v1/system/status", failure(500, "Database unreachable"));
    await renderInApp(<SystemStatusPage />);

    expect(await screen.findByText("Database unreachable")).toBeVisible();
  });

  test("is for owners only, and says who that is", async () => {
    const owner = { userId: "usr_owner", role: "owner", user: { name: "Olivia Owner", email: "olivia@acme.test" } };
    installFakeApi().on("GET", "/api/auth/organization/list-members", reply({ members: [owner], total: 1 }));
    await renderInApp(<SystemStatusPage />, { role: "admin" });

    expect(screen.getByText("Owners only")).toBeVisible();
    expect(await screen.findByText("Olivia Owner owns Acme and can see how the server is doing.")).toBeVisible();
  });
});
