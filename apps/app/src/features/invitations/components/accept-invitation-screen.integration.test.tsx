// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { AcceptInvitationScreen } from "#app/features/invitations/components/accept-invitation-screen";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const AUTH = "/api/auth/organization";
const ROUTES = ["/home", "/library", "/sign-in", "/sign-up"];

const INVITATION = {
  id: "inv_1",
  email: "ada@example.test",
  role: "admin",
  status: "pending",
  organizationId: "org_acme",
  organizationName: "Acme",
  organizationSlug: "acme",
  inviterId: "usr_owner",
  inviterEmail: "olivia@acme.test",
  expiresAt: "2026-12-15T08:00:00.000Z",
};

describe("Accept invitation screen", () => {
  test("asks a visitor without a session to sign in or sign up and come back", async () => {
    const api = installFakeApi();
    await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn={false} />, { paths: ROUTES });

    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/sign-in?redirect=%2Faccept-invitation%2Finv_1",
    );
    expect(screen.getByRole("link", { name: "Create an account" })).toHaveAttribute(
      "href",
      "/sign-up?redirect=%2Faccept-invitation%2Finv_1",
    );
    expect(api.requests).toHaveLength(0);
  });

  test("tells the invited person who invited them, to what, and as which role", async () => {
    installFakeApi().on("GET", `${AUTH}/get-invitation`, reply(INVITATION));
    await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, { paths: ROUTES });

    expect(await screen.findByText("Join Acme")).toBeVisible();
    expect(screen.getByText("olivia@acme.test invited you to join as an admin.")).toBeVisible();
  });

  test("joins the organization and opens its home page", async () => {
    const api = installFakeApi()
      .on("GET", `${AUTH}/get-invitation`, reply(INVITATION))
      .on("POST", `${AUTH}/accept-invitation`, reply({ invitation: INVITATION, member: { id: "mem_1" } }));
    const { user, router } = await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, {
      paths: ROUTES,
    });

    await user.click(await screen.findByRole("button", { name: "Accept invitation" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/home");
    });
    expect(api.requestsTo("POST", `${AUTH}/accept-invitation`).map((request) => request.body)).toEqual([
      { invitationId: "inv_1" },
    ]);
  });

  test("declines the invitation and goes home", async () => {
    const api = installFakeApi()
      .on("GET", `${AUTH}/get-invitation`, reply(INVITATION))
      .on("POST", `${AUTH}/reject-invitation`, reply({ invitation: INVITATION }));
    const { user, router } = await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, {
      paths: ROUTES,
    });

    await user.click(await screen.findByRole("button", { name: "Decline" }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe("/home");
    });
    expect(api.requestsTo("POST", `${AUTH}/reject-invitation`).map((request) => request.body)).toEqual([
      { invitationId: "inv_1" },
    ]);
  });

  test("explains an invitation meant for another email address and offers to switch account", async () => {
    installFakeApi().on("GET", `${AUTH}/get-invitation`, failure(403, "You are not the recipient of the invitation"));
    await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, { paths: ROUTES });

    expect(await screen.findByText("This invitation is for another email address")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out and use another account" })).toBeVisible();
  });

  test("explains an expired or used invitation without offering to switch account", async () => {
    installFakeApi().on("GET", `${AUTH}/get-invitation`, failure(400, "Invitation not found"));
    await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, { paths: ROUTES });

    expect(await screen.findByText("This invitation is no longer valid")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Sign out and use another account" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to your library" })).toBeVisible();
  });

  test("offers to ask again when the server failed", async () => {
    const api = installFakeApi().on("GET", `${AUTH}/get-invitation`, failure(500, "Something broke"));
    const { user } = await renderInApp(<AcceptInvitationScreen invitationId="inv_1" signedIn />, { paths: ROUTES });

    expect(await screen.findByText("Could not load the invitation")).toBeVisible();
    api.on("GET", `${AUTH}/get-invitation`, reply(INVITATION));
    await user.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("Join Acme")).toBeVisible();
  });
});
