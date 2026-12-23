// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { AccountSettingsPage } from "#app/features/settings/components/account-settings-page";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const AUTH = "/api/auth";
const USER = {
  id: "usr_maya",
  name: "Maya Chen",
  email: "maya@acme.test",
  emailVerified: true,
  twoFactorEnabled: false,
};
const CHROME_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const FIREFOX_WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0";

interface SessionFixture {
  id: string;
  token: string;
  userAgent: string;
  ipAddress: string;
}

function sessionRow({ id, token, userAgent, ipAddress }: SessionFixture) {
  return {
    id,
    token,
    userId: USER.id,
    userAgent,
    ipAddress,
    expiresAt: "2026-12-30T08:00:00.000Z",
    createdAt: "2026-12-01T08:00:00.000Z",
    updatedAt: "2026-12-01T08:00:00.000Z",
  };
}

function accountRow(providerId: string) {
  return {
    id: `acc_${providerId}`,
    providerId,
    accountId: `${providerId}_1`,
    userId: USER.id,
    scopes: [],
    createdAt: "2026-11-02T08:00:00.000Z",
    updatedAt: "2026-11-02T08:00:00.000Z",
  };
}

const CURRENT: SessionFixture = { id: "ses_here", token: "tok_here", userAgent: CHROME_MAC, ipAddress: "10.0.0.2" };
const LAPTOP: SessionFixture = {
  id: "ses_laptop",
  token: "tok_laptop",
  userAgent: FIREFOX_WINDOWS,
  ipAddress: "10.0.0.9",
};

/** A fake auth API whose sessions and linked accounts change as the page edits them. */
function fakeAccountServer({ providers = ["credential"] }: { providers?: string[] } = {}) {
  const sessions = [CURRENT, LAPTOP];
  const accounts = [...providers];
  const exports: unknown[] = [];
  const notifications = {
    videoFailed: true,
    videoReady: false,
    recordingReady: true,
    memberJoined: true,
    reviewRequests: true,
    weeklySummary: false,
  };
  return installFakeApi()
    .on("GET", "/api/v1/me/notifications", () => reply(notifications))
    .on("GET", "/api/v1/me/exports", () => reply({ data: exports }))
    .on("POST", "/api/v1/me/exports", () => {
      const queued = {
        id: "exp_mine",
        kind: "account",
        query: null,
        status: "queued",
        byteSize: null,
        videoCount: null,
        error: null,
        createdAt: "2026-12-10T08:00:00.000Z",
        completedAt: null,
        expiresAt: null,
      };
      exports.push(queued);
      return reply(queued, 202);
    })
    .on("PATCH", "/api/v1/me/notifications", ({ body }) => {
      Object.assign(notifications, z.record(z.string(), z.boolean()).parse(body));
      return reply(notifications);
    })
    .on("GET", `${AUTH}/get-session`, reply(null))
    .on("GET", `${AUTH}/list-sessions`, () => reply(sessions.map((session) => sessionRow(session))))
    .on("GET", `${AUTH}/list-accounts`, () => reply(accounts.map((providerId) => accountRow(providerId))))
    .on("POST", `${AUTH}/update-user`, reply({ status: true }))
    .on("POST", `${AUTH}/change-email`, reply({ status: true }))
    .on("POST", `${AUTH}/change-password`, ({ body }) => {
      const { currentPassword } = z.object({ currentPassword: z.string() }).parse(body);
      return currentPassword === "wrong-pass" ? failure(400, "Invalid password") : reply({ token: null, user: USER });
    })
    .on("POST", `${AUTH}/revoke-session`, ({ body }) => {
      const { token } = z.object({ token: z.string() }).parse(body);
      const index = sessions.findIndex((session) => session.token === token);
      if (index !== -1) sessions.splice(index, 1);
      return reply({ status: true });
    })
    .on("POST", `${AUTH}/revoke-other-sessions`, () => {
      sessions.splice(0, sessions.length, CURRENT);
      return reply({ status: true });
    })
    .on("POST", `${AUTH}/unlink-account`, ({ body }) => {
      const { accountId } = z.object({ accountId: z.string() }).parse(body);
      const index = accounts.findIndex((providerId) => accountRow(providerId).id === accountId);
      if (index !== -1) accounts.splice(index, 1);
      return reply({ status: true });
    });
}

async function renderPage(socialProviders: ("github" | "discord")[] = []) {
  return renderInApp(
    <AccountSettingsPage user={USER} currentSessionId={CURRENT.id} socialProviders={socialProviders} />,
  );
}

describe("Account settings page", () => {
  test("saves a new name", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    const save = screen.getByRole("button", { name: "Save profile" });
    expect(save).toBeDisabled();
    expect(screen.getByText("maya@acme.test")).toBeVisible();
    expect(screen.getByText("Verified")).toBeVisible();

    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "  Maya R. Chen ");
    await user.click(save);

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/update-user`).map((request) => request.body)).toEqual([
        { name: "Maya R. Chen" },
      ]);
    });
  });

  test("asks to move the account to another address, confirmed from that address", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    expect(screen.getByText("We send a link to the new address. Nothing changes until you open it.")).toBeVisible();
    await user.type(screen.getByLabelText("New email address"), " Maya@NewCo.test ");
    await user.click(screen.getByRole("button", { name: "Change email" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/change-email`).map((request) => request.body)).toEqual([
        { newEmail: "maya@newco.test", callbackURL: "http://localhost:4000/settings/account" },
      ]);
    });
    await waitFor(() => {
      expect(screen.getByLabelText("New email address")).toHaveValue("");
    });
    expect(screen.getByText("maya@acme.test")).toBeVisible();
  });

  test("refuses an invalid new address before asking the API", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.type(screen.getByLabelText("New email address"), "not-an-email");
    await user.click(screen.getByRole("button", { name: "Change email" }));

    expect(await screen.findByText("Enter a valid email address")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/change-email`)).toHaveLength(0);
  });

  test("changes the password and signs out the other devices", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.type(await screen.findByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-password-1");
    await user.type(screen.getByLabelText("Confirm the new password"), "new-password-1");
    await user.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/change-password`).map((request) => request.body)).toEqual([
        { currentPassword: "old-password", newPassword: "new-password-1", revokeOtherSessions: true },
      ]);
    });
    await waitFor(() => {
      expect(screen.getByLabelText("Current password")).toHaveValue("");
    });
  });

  test("refuses a confirmation that does not match", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.type(await screen.findByLabelText("Current password"), "old-password");
    await user.type(screen.getByLabelText("New password"), "new-password-1");
    await user.type(screen.getByLabelText("Confirm the new password"), "new-password-2");
    await user.click(screen.getByRole("button", { name: "Change password" }));

    expect(await screen.findByText("The passwords do not match")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/change-password`)).toHaveLength(0);
  });

  test("keeps the typed password when the current one is wrong", async () => {
    fakeAccountServer();
    const { user } = await renderPage();

    await user.type(await screen.findByLabelText("Current password"), "wrong-pass");
    await user.type(screen.getByLabelText("New password"), "new-password-1");
    await user.type(screen.getByLabelText("Confirm the new password"), "new-password-1");
    await user.click(screen.getByRole("button", { name: "Change password" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Change password" })).toBeEnabled();
    });
    expect(screen.getByLabelText("Current password")).toHaveValue("wrong-pass");
  });

  test("hides the password section from an account without one", async () => {
    fakeAccountServer({ providers: ["github"] });
    await renderPage(["github"]);

    const methods = within(await screen.findByRole("list", { name: "Sign-in methods" }));
    expect(methods.getByText("No password: you sign in with a connected account")).toBeVisible();
    expect(screen.queryByLabelText("Current password")).not.toBeInTheDocument();
    // GitHub is the only way in, so it cannot be disconnected.
    expect(methods.getByRole("button", { name: "Disconnect" })).toBeDisabled();
  });

  test("disconnects a social account when a password remains", async () => {
    const api = fakeAccountServer({ providers: ["credential", "github"] });
    const { user } = await renderPage(["github", "discord"]);

    const methods = within(await screen.findByRole("list", { name: "Sign-in methods" }));
    expect(methods.getByRole("button", { name: "Connect Discord" })).toBeEnabled();
    await user.click(methods.getByRole("button", { name: "Disconnect" }));

    expect(await methods.findByRole("button", { name: "Connect GitHub" })).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/unlink-account`).map((request) => request.body)).toEqual([
      { accountId: "acc_github" },
    ]);
  });

  test("uploads a profile photo", async () => {
    const api = fakeAccountServer().on("POST", "/api/v1/me/photo", reply({ image: "http://api.test/me.png" }));
    const { user } = await renderPage();

    await user.upload(screen.getByLabelText("Photo file"), new File(["png"], "me.png", { type: "image/png" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", "/api/v1/me/photo")).toHaveLength(1);
    });
  });

  test("lists the sessions, this device first, and signs one out", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    const list = await screen.findByRole("list", { name: "Sessions" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Chrome on macOS");
    expect(first).toHaveTextContent("This device");
    expect(second).toHaveTextContent("Firefox on Windows");
    expect(screen.getByText("1 other device signed in.")).toBeVisible();

    if (!second) throw new Error("expected a second session");
    await user.click(within(second).getByRole("button", { name: "Sign out" }));

    expect(await screen.findByText("No other device is signed in.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/revoke-session`).map((request) => request.body)).toEqual([
      { token: "tok_laptop" },
    ]);
    expect(screen.getByRole("button", { name: "Sign out other devices" })).toBeDisabled();
  });

  test("signs out every other device at once", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.click(await screen.findByRole("button", { name: "Sign out other devices" }));

    expect(await screen.findByText("No other device is signed in.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/revoke-other-sessions`)).toHaveLength(1);
  });

  test("turns an email notification on", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    const ready = await screen.findByRole("switch", { name: "A video I uploaded is ready" });
    expect(ready).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "A video I uploaded failed" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Someone asks me to review a video" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Weekly summary of views" })).not.toBeChecked();
    await user.click(ready);

    await waitFor(() => {
      expect(screen.getByRole("switch", { name: "A video I uploaded is ready" })).toBeChecked();
    });
    expect(api.requestsTo("PATCH", "/api/v1/me/notifications").map((request) => request.body)).toEqual([
      { videoReady: true },
    ]);
  });

  test("exports the person's own data", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.click(await screen.findByRole("button", { name: "Request export" }));

    const list = within(await screen.findByRole("list", { name: "Your exports" }));
    expect(list.getByText("Your data")).toBeVisible();
    expect(list.getByText("Queued")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/me/exports")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Request export" })).toBeDisabled();
  });

  test("asks for the phrase and the password before deleting the account", async () => {
    fakeAccountServer();
    const { user } = await renderPage();
    await screen.findByRole("list", { name: "Sign-in methods" });

    await user.click(screen.getByRole("button", { name: "Delete account" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete your account?" }));
    const confirm = dialog.getByRole("button", { name: "Delete account" });
    expect(confirm).toBeDisabled();

    await user.type(dialog.getByLabelText(/to confirm/), "delete my account");
    expect(confirm).toBeDisabled();
    await user.type(dialog.getByLabelText("Your password"), "old-password");
    expect(confirm).toBeEnabled();
  });

  test("sets up two-factor authentication with the password and a code from the app", async () => {
    const api = fakeAccountServer()
      .on(
        "POST",
        `${AUTH}/two-factor/enable`,
        reply({
          totpURI: "otpauth://totp/Vidcastx:maya%40acme.test?secret=JBSWY3DPEHPK3PXP&issuer=Vidcastx",
          backupCodes: ["aaaa-1111", "bbbb-2222"],
        }),
      )
      .on("POST", `${AUTH}/two-factor/verify-totp`, reply({ token: "tok", user: USER }));
    const { user } = await renderPage();

    await user.type(await screen.findByLabelText("Account password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Set up two-factor" }));

    expect(await screen.findByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
    expect(screen.getByRole("img", { name: "QR code of the setup key" })).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Backup codes" })).getByText("aaaa-1111")).toBeVisible();
    await user.type(screen.getByLabelText("Code from the app"), "123456");
    await user.click(screen.getByRole("button", { name: "Turn on" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/two-factor/verify-totp`).map((request) => request.body)).toEqual([
        { code: "123456" },
      ]);
    });
    expect(api.requestsTo("POST", `${AUTH}/two-factor/enable`).map((request) => request.body)).toEqual([
      { password: "correct-horse" },
    ]);
  });
});
