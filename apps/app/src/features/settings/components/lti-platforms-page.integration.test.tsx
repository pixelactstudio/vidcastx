// @vitest-environment jsdom
import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { LtiPlatformsPage } from "#app/features/settings/components/lti-platforms-page";
import { installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const PLATFORMS = "/api/v1/organization/lti/platforms";
const TOOL = {
  loginUrl: "https://api.example.test/api/lti/login",
  launchUrl: "https://api.example.test/api/lti/launch",
  deepLinkingUrl: "https://api.example.test/api/lti/launch",
  jwksUrl: "https://api.example.test/api/lti/jwks",
};
const CANVAS = {
  id: "ltp_canvas",
  name: "Canvas",
  issuer: "https://canvas.instructure.com",
  clientId: "10000000000001",
  deploymentId: null,
  authLoginUrl: "https://sso.canvaslms.com/api/lti/authorize_redirect",
  jwksUrl: "https://sso.canvaslms.com/api/lti/security/jwks",
  createdAt: "2026-12-10T09:00:00.000Z",
  lastLaunchAt: null,
};

describe("Learning platforms page (MKT-26)", () => {
  test("shows the tool's URLs, registers a platform and removes one", async () => {
    let platforms = [CANVAS];
    const api = installFakeApi()
      .on("GET", PLATFORMS, () => reply({ tool: TOOL, data: platforms }))
      .on("POST", PLATFORMS, () => {
        const moodle = { ...CANVAS, id: "ltp_moodle", name: "Moodle", issuer: "https://moodle.example.edu" };
        platforms = [moodle, ...platforms];
        return reply(moodle, 201);
      })
      .on("DELETE", `${PLATFORMS}/:platformId`, () => {
        platforms = platforms.filter((platform) => platform.id !== "ltp_canvas");
        return reply({ status: "deleted", id: "ltp_canvas" });
      });
    const { user } = await renderInApp(<LtiPlatformsPage />);

    expect(await screen.findByDisplayValue(TOOL.loginUrl)).toBeVisible();
    expect(screen.getByDisplayValue(TOOL.jwksUrl)).toBeVisible();
    expect(screen.getByText("No launch yet")).toBeVisible();
    expect(within(screen.getByRole("list", { name: "Learning platforms" })).getByText("Canvas")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Register a platform" }));
    await user.click(await screen.findByRole("button", { name: "Register" }));
    expect(await screen.findByText("Give the platform a name.")).toBeVisible();
    expect(api.requestsTo("POST", PLATFORMS)).toHaveLength(0);

    await user.type(screen.getByLabelText("Name"), "Moodle");
    await user.type(screen.getByLabelText("Issuer"), "https://moodle.example.edu");
    await user.type(screen.getByLabelText("Client ID"), "abc123");
    await user.type(screen.getByLabelText("Authentication request URL"), "https://moodle.example.edu/mod/lti/auth.php");
    await user.type(screen.getByLabelText("Platform JWK set URL"), "https://moodle.example.edu/mod/lti/certs.php");
    await user.click(screen.getByRole("button", { name: "Register" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", PLATFORMS)[0]?.body).toEqual({
        name: "Moodle",
        issuer: "https://moodle.example.edu",
        clientId: "abc123",
        deploymentId: null,
        authLoginUrl: "https://moodle.example.edu/mod/lti/auth.php",
        jwksUrl: "https://moodle.example.edu/mod/lti/certs.php",
      });
    });
    expect(await screen.findByText("Moodle")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Remove Canvas" }));
    const question = within(await screen.findByRole("alertdialog", { name: "Remove Canvas?" }));
    await user.click(question.getByRole("button", { name: "Remove platform" }));
    await waitFor(() => {
      expect(screen.queryByText("Canvas")).toBeNull();
    });
    expect(api.requestsTo("DELETE", `${PLATFORMS}/ltp_canvas`)).toHaveLength(1);
  });

  test("says why a platform was not registered, and keeps what was typed", async () => {
    installFakeApi()
      .on("GET", PLATFORMS, reply({ tool: TOOL, data: [] }))
      .on("POST", PLATFORMS, reply({ error: "This issuer and client ID are already registered." }, 409));
    const { user } = await renderInApp(<LtiPlatformsPage />);

    expect(await screen.findByText(/^No platform is registered yet\./)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Register a platform" }));
    await user.type(await screen.findByLabelText("Name"), "Canvas");
    await user.type(screen.getByLabelText("Issuer"), CANVAS.issuer);
    await user.type(screen.getByLabelText("Client ID"), CANVAS.clientId);
    await user.type(screen.getByLabelText("Authentication request URL"), CANVAS.authLoginUrl);
    await user.type(screen.getByLabelText("Platform JWK set URL"), CANVAS.jwksUrl);
    await user.click(screen.getByRole("button", { name: "Register" }));

    expect(await screen.findByText("This issuer and client ID are already registered.")).toBeVisible();
    expect(screen.getByLabelText("Name")).toHaveValue("Canvas");
  });

  test("is only for owners and admins", async () => {
    const api = installFakeApi();
    await renderInApp(<LtiPlatformsPage />, { role: "member" });
    expect(await screen.findByText("Owners and admins only")).toBeVisible();
    expect(api.requestsTo("GET", PLATFORMS)).toHaveLength(0);
  });
});
