// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { TwoFactorSetupScreen } from "#app/features/settings/components/two-factor-setup-screen";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const AUTH = "/api/auth";

const ACCOUNT = {
  id: "acc_1",
  providerId: "credential",
  accountId: "usr_1",
  userId: "usr_1",
  scopes: [],
  createdAt: "2026-11-02T08:00:00.000Z",
  updatedAt: "2026-11-02T08:00:00.000Z",
};

const SETUP = {
  totpURI: "otpauth://totp/Vidcastx:ada%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=Vidcastx",
  backupCodes: ["aaaa-1111", "bbbb-2222"],
};

describe("Two-factor setup screen", () => {
  test("goes from the password to the key, the backup codes and the code, and says it is on", async () => {
    const api = installFakeApi()
      .on("GET", `${AUTH}/list-accounts`, reply([ACCOUNT]))
      .on("POST", `${AUTH}/two-factor/enable`, reply(SETUP))
      .on("POST", `${AUTH}/two-factor/verify-totp`, reply({ token: "tok" }));
    const { user } = await renderInApp(<TwoFactorSetupScreen userId="usr_1" enabled={false} />, { paths: ["/home"] });

    await user.type(await screen.findByLabelText("Account password"), "correct-horse");
    await user.click(screen.getByRole("button", { name: "Set up two-factor" }));
    expect(await screen.findByText("JBSW Y3DP EHPK 3PXP")).toBeVisible();
    expect(screen.getByRole("list", { name: "Backup codes" })).toHaveTextContent("aaaa-1111");

    await user.type(screen.getByLabelText("Code from the app"), "123456");
    await user.click(screen.getByRole("button", { name: "Turn on" }));

    expect(await screen.findByRole("heading", { name: "Two-factor authentication is on" })).toBeVisible();
    expect(api.requestsTo("POST", `${AUTH}/two-factor/enable`).map((request) => request.body)).toEqual([
      { password: "correct-horse" },
    ]);
    await waitFor(() => {
      expect(api.requestsTo("POST", `${AUTH}/two-factor/verify-totp`)).toHaveLength(1);
    });
  });

  test("says that the password is not right", async () => {
    installFakeApi()
      .on("GET", `${AUTH}/list-accounts`, reply([ACCOUNT]))
      .on("POST", `${AUTH}/two-factor/enable`, reply({ message: "Invalid password" }, 400));
    const { user } = await renderInApp(<TwoFactorSetupScreen userId="usr_1" enabled={false} />, { paths: ["/home"] });

    await user.type(await screen.findByLabelText("Account password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Set up two-factor" }));

    expect(await screen.findByText("This is not your password.")).toBeVisible();
  });
});
