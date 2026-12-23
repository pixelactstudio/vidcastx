import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

// @vitest-environment jsdom
import { Toaster } from "@vidcastx/ui/components/sonner";

import { SignInForm } from "#app/features/auth/components/sign-in-form";
import { SignUpForm } from "#app/features/auth/components/sign-up-form";
import { TwoFactorForm } from "#app/features/auth/components/two-factor-form";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const PATHS = ["/sign-in", "/sign-up", "/forgot-password", "/two-factor", "/home"];

async function signIn(user: Awaited<ReturnType<typeof renderInApp>>["user"]) {
  await user.type(screen.getByLabelText("Email"), "ada@example.test");
  await user.type(screen.getByLabelText("Password"), "a-password-1");
  await user.click(screen.getByRole("button", { name: "Sign in" }));
}

describe("Sign in", () => {
  test("says the email or the password is wrong, not which", async () => {
    installFakeApi().on(
      "POST",
      "/api/auth/sign-in/email",
      reply({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }, 401),
    );
    const { user } = await renderInApp(<SignInForm socialProviders={[]} captcha={null} />, { paths: PATHS });

    await signIn(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
  });

  test("goes on to the second step for an account with two-factor, keeping where it was headed", async () => {
    installFakeApi().on("POST", "/api/auth/sign-in/email", reply({ twoFactorRedirect: true }));
    const { user, router } = await renderInApp(
      <SignInForm socialProviders={[]} captcha={null} redirectTo="/library" />,
      { paths: PATHS },
    );

    await signIn(user);

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/two-factor");
    });
    expect(router.state.location.search).toEqual({ redirect: "/library" });
  });

  test("offers only the providers when password sign-in is off", async () => {
    await renderInApp(<SignInForm socialProviders={["github"]} captcha={null} passwordEnabled={false} />, {
      paths: PATHS,
    });

    expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeVisible();
    expect(screen.getByText("This server signs in with the providers above only.")).toBeVisible();
    expect(screen.queryByLabelText("Email")).not.toBeInTheDocument();
  });

  test("says which provider sent the browser back without a session", async () => {
    await renderInApp(
      <>
        <SignInForm socialProviders={["github"]} captcha={null} failedProvider="github" />
        <Toaster />
      </>,
      { paths: PATHS },
    );

    expect(await screen.findByText("Could not sign in with GitHub")).toBeVisible();
    expect(screen.getByText("Try again, or use your email and password.")).toBeVisible();
  });
});

describe("Sign up", () => {
  test("says who may make an account, and why the server refused one", async () => {
    installFakeApi().on(
      "POST",
      "/api/auth/sign-up/email",
      reply({ code: "SIGN_UP_DOMAIN_NOT_ALLOWED", message: "Sign-up is limited to some email domains." }, 403),
    );
    const { user } = await renderInApp(
      <SignUpForm socialProviders={[]} captcha={null} signUpMode="open" allowedDomains={["example.test"]} />,
      { paths: PATHS },
    );

    expect(screen.getByText("Use your example.test address")).toBeVisible();
    await user.type(screen.getByLabelText("Name"), "Ada");
    await user.type(screen.getByLabelText("Email"), "ada@elsewhere.test");
    await user.type(screen.getByLabelText("Password"), "a-password-1");
    await user.click(screen.getByRole("button", { name: "Create account" }));

    expect(await screen.findByText("This email domain is not allowed")).toBeVisible();
  });
});

describe("Two-factor sign-in", () => {
  test("asks for all six digits, then says what to do about a code that did not work", async () => {
    const api = installFakeApi().on(
      "POST",
      "/api/auth/two-factor/verify-totp",
      reply({ code: "INVALID_CODE", message: "Invalid code" }, 401),
    );
    const { user } = await renderInApp(<TwoFactorForm />, { paths: PATHS });

    await user.type(screen.getByLabelText("Code"), "418");
    await user.click(screen.getByRole("button", { name: "Verify" }));
    expect(await screen.findByText("Enter all 6 digits")).toBeVisible();
    expect(api.requests).toHaveLength(0);

    await user.type(screen.getByLabelText("Code"), "207");
    await user.click(screen.getByRole("button", { name: "Verify" }));

    expect(await screen.findByText("That code did not work")).toBeVisible();
    expect(screen.getByText("Wait for the next one in your app and try again.")).toBeVisible();
  });
});
