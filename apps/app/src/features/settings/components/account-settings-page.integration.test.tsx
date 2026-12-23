// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { z } from "zod";

import { AccountSettingsPage } from "#app/features/settings/components/account-settings-page";
import { installFakeApi, reply } from "#app/test/fake-api";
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

/** An error in the auth server's shape, which names it `message`. */
function refusal(message: string) {
  return reply({ message }, 400);
}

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
      return currentPassword === "wrong-pass" ? refusal("Invalid password") : reply({ token: null, user: USER });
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
  test("saves a new name from the save bar", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    const name = screen.getByLabelText("Name");
    await user.clear(name);
    await user.type(name, "  Maya R. Chen ");
    expect(screen.getByText("Your name is changed")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/update-user`).map((request) => request.body)).toEqual([
        { name: "Maya R. Chen" },
      ]);
    });
  });

  test("refuses an empty name", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.clear(screen.getByLabelText("Name"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByText("Enter your name.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/update-user`)).toHaveLength(0);
  });

  test("asks to move the account to another address, confirmed from that address", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.click(await screen.findByRole("button", { name: "Change email" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Change your email address" }));
    expect(dialog.getByText("We send a link to the new address. Nothing changes until you open it.")).toBeVisible();
    await user.type(dialog.getByLabelText("New email address"), " Maya@NewCo.test ");
    await user.click(dialog.getByRole("button", { name: "Send the link" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/change-email`).map((request) => request.body)).toEqual([
        { newEmail: "maya@newco.test", callbackURL: "http://localhost:4000/settings/account" },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
    expect(screen.getByText("maya@acme.test")).toBeVisible();
  });

  test("refuses an invalid new address before asking the API", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.click(await screen.findByRole("button", { name: "Change email" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(dialog.getByLabelText("New email address"), "not-an-email");
    await user.click(dialog.getByRole("button", { name: "Send the link" }));

    expect(await dialog.findByText("Enter a valid email address.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/change-email`)).toHaveLength(0);
  });

  async function openPasswordDialog() {
    const view = await renderPage();
    await view.user.click(await screen.findByRole("button", { name: "Change password" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Change your password" }));
    return { ...view, dialog };
  }

  async function typePasswords(
    { user, dialog }: Awaited<ReturnType<typeof openPasswordDialog>>,
    current: string,
    again = "new-password-1",
  ) {
    await user.type(dialog.getByLabelText("Current password"), current);
    await user.type(dialog.getByLabelText("New password"), "new-password-1");
    await user.type(dialog.getByLabelText("New password again"), again);
    await user.click(dialog.getByRole("button", { name: "Change password" }));
  }

  test("changes the password and signs out the other devices", async () => {
    const api = fakeAccountServer();
    const view = await openPasswordDialog();

    await typePasswords(view, "old-password");

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/change-password`).map((request) => request.body)).toEqual([
        { currentPassword: "old-password", newPassword: "new-password-1", revokeOtherSessions: true },
      ]);
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });
  });

  test("refuses a confirmation that does not match", async () => {
    const api = fakeAccountServer();
    const view = await openPasswordDialog();

    await typePasswords(view, "old-password", "new-password-2");

    expect(await view.dialog.findByText("The passwords do not match.")).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/change-password`)).toHaveLength(0);
  });

  test("says under the field that the current password is wrong", async () => {
    fakeAccountServer();
    const view = await openPasswordDialog();

    await typePasswords(view, "wrong-pass");

    expect(await view.dialog.findByText("This is not your password.")).toBeVisible();
    expect(view.dialog.getByLabelText("Current password")).toHaveValue("wrong-pass");
  });

  test("offers no password change to an account without one, and keeps its only way in", async () => {
    fakeAccountServer({ providers: ["github"] });
    await renderPage(["github"]);

    const methods = within(await screen.findByRole("list", { name: "Ways to sign in" }));
    expect(methods.getByText("None. You sign in with GitHub.")).toBeVisible();
    expect(methods.getByText("Your only way in")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument();
    expect(methods.queryByRole("button", { name: "Disconnect GitHub" })).not.toBeInTheDocument();
  });

  test("disconnects a social account after asking", async () => {
    const api = fakeAccountServer({ providers: ["credential", "github"] });
    const { user } = await renderPage(["github", "discord"]);

    const methods = within(await screen.findByRole("list", { name: "Ways to sign in" }));
    expect(methods.getByRole("button", { name: "Connect Discord" })).toBeEnabled();
    await user.click(methods.getByRole("button", { name: "Disconnect GitHub" }));
    const dialog = within(await screen.findByRole("alertdialog", { name: "Disconnect GitHub?" }));
    await user.click(dialog.getByRole("button", { name: "Disconnect" }));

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

  test("lists the devices, this one first, and signs one out", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    const list = await screen.findByRole("list", { name: "Signed-in devices" });
    const [first, second] = within(list).getAllByRole("listitem");
    expect(first).toHaveTextContent("Chrome on macOS");
    expect(first).toHaveTextContent("This device");
    expect(second).toHaveTextContent("Firefox on Windows");

    await user.click(screen.getByRole("button", { name: "Sign out Firefox on Windows" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Sign out other devices" })).toBeDisabled();
    });
    expect(api.requestsTo("POST", `${AUTH}/revoke-session`).map((request) => request.body)).toEqual([
      { token: "tok_laptop" },
    ]);
  });

  test("signs out every other device at once", async () => {
    const api = fakeAccountServer();
    const { user } = await renderPage();

    await user.click(await screen.findByRole("button", { name: "Sign out other devices" }));

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Sign out Firefox on Windows" })).not.toBeInTheDocument();
    });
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

    await user.click(await screen.findByRole("button", { name: "Export my data" }));

    const list = within(await screen.findByRole("list", { name: "Your exports" }));
    expect(list.getByText("Your data")).toBeVisible();
    expect(list.getByText("Preparing")).toBeVisible();
    expect(api.requestsTo("POST", "/api/v1/me/exports")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Export my data" })).toBeDisabled();
  });

  test("asks for the phrase and the password before deleting the account", async () => {
    fakeAccountServer();
    const { user } = await renderPage();
    await screen.findByRole("list", { name: "Ways to sign in" });

    await user.click(screen.getByRole("button", { name: "Delete account" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete your account?" }));
    const confirm = dialog.getByRole("button", { name: "Delete account" });
    expect(confirm).toBeDisabled();

    await user.type(dialog.getByLabelText(/to confirm/), "delete my account");
    expect(confirm).toBeDisabled();
    await user.type(dialog.getByLabelText("Your password"), "old-password");
    expect(confirm).toBeEnabled();
  });

  const SETUP = {
    totpURI: "otpauth://totp/Vidcastx:maya%40acme.test?secret=JBSWY3DPEHPK3PXP&issuer=Vidcastx",
    backupCodes: ["aaaa-1111", "bbbb-2222"],
  };

  test("sets up two-factor authentication with the password and a code from the app", async () => {
    const api = fakeAccountServer()
      .on("POST", `${AUTH}/two-factor/enable`, reply(SETUP))
      .on("POST", `${AUTH}/two-factor/verify-totp`, reply({ token: "tok", user: USER }));
    const { user } = await renderPage();

    await user.click(screen.getByRole("button", { name: "Set up two-factor" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Set up two-factor authentication" }));
    await user.type(await dialog.findByLabelText("Your password"), "correct-horse");
    await user.click(dialog.getByRole("button", { name: "Continue" }));

    expect(await dialog.findByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
    expect(dialog.getByRole("img", { name: "QR code of the setup key" })).toBeVisible();
    expect(within(dialog.getByRole("list", { name: "Backup codes" })).getByText("aaaa-1111")).toBeVisible();
    await user.type(dialog.getByLabelText("Code from the app"), "123456");
    await user.click(dialog.getByRole("button", { name: "Turn on" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/two-factor/verify-totp`).map((request) => request.body)).toEqual([
        { code: "123456" },
      ]);
    });
    expect(api.requestsTo("POST", `${AUTH}/two-factor/enable`).map((request) => request.body)).toEqual([
      { password: "correct-horse" },
    ]);
  });

  test("says under the field that the password is wrong", async () => {
    fakeAccountServer().on("POST", `${AUTH}/two-factor/enable`, refusal("Invalid password"));
    const { user } = await renderPage();

    await user.click(screen.getByRole("button", { name: "Set up two-factor" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.type(await dialog.findByLabelText("Your password"), "wrong-pass");
    await user.click(dialog.getByRole("button", { name: "Continue" }));

    expect(await dialog.findByText("This is not your password.")).toBeVisible();
  });

  test("names the organization that keeps the account from being deleted", async () => {
    fakeAccountServer().on(
      "POST",
      `${AUTH}/delete-user`,
      refusal("You are the only owner of Acme. Make someone else an owner or delete the organization first."),
    );
    const { user } = await renderPage();
    await screen.findByRole("list", { name: "Ways to sign in" });

    await user.click(screen.getByRole("button", { name: "Delete account" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Delete your account?" }));
    await user.type(dialog.getByLabelText(/to confirm/), "delete my account");
    await user.type(dialog.getByLabelText("Your password"), "old-password");
    await user.click(dialog.getByRole("button", { name: "Delete account" }));

    expect(await dialog.findByText("You are the only owner of Acme")).toBeVisible();
  });
});
