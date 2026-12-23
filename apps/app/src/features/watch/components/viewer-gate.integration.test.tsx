// @vitest-environment jsdom
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, test, vi } from "vitest";

import { ViewerGate } from "#app/features/watch/components/viewer-gate";
import { failure, installFakeApi, reply } from "#app/test/fake-api";
import { renderInApp } from "#app/test/render";

const UNLOCK = "/api/v1/playback/pb_abc/unlock";

describe("Viewer gate", () => {
  test("trades the right password for a token (MKT-17)", async () => {
    const api = installFakeApi().on(
      "POST",
      UNLOCK,
      reply({ token: "eyJ.minted", expiresAt: "2026-12-11T10:00:00.000Z" }),
    );
    const onUnlock = vi.fn();
    const { user } = await renderInApp(
      <ViewerGate failure="password" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={onUnlock} />,
    );

    expect(screen.getByRole("heading", { name: "This video is protected" })).toBeVisible();
    await user.type(screen.getByLabelText("Password"), "open sesame");
    await user.click(screen.getByRole("button", { name: "Watch" }));

    await waitFor(() => {
      expect(onUnlock).toHaveBeenCalledWith("eyJ.minted");
    });
    expect(api.requestsTo("POST", UNLOCK)[0]?.body).toEqual({ password: "open sesame" });
  });

  test("says so when the password is wrong, and stays on the form", async () => {
    installFakeApi().on("POST", UNLOCK, failure(403, "Wrong password"));
    const onUnlock = vi.fn();
    const { user } = await renderInApp(
      <ViewerGate failure="password" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={onUnlock} />,
    );

    await user.type(screen.getByLabelText("Password"), "guess");
    await user.click(screen.getByRole("button", { name: "Watch" }));

    expect(await screen.findByText("Wrong password")).toBeVisible();
    expect(onUnlock).not.toHaveBeenCalled();
  });

  test("lets the viewer try again after a refusal", async () => {
    const api = installFakeApi().on("POST", UNLOCK, failure(429, "Too many requests"));
    const { user } = await renderInApp(
      <ViewerGate failure="password" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={vi.fn()} />,
    );

    await user.type(screen.getByLabelText("Password"), "guess");
    await user.click(screen.getByRole("button", { name: "Watch" }));
    expect(await screen.findByText("Too many tries. Try again later.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Watch" }));

    await waitFor(() => {
      expect(api.requestsTo("POST", UNLOCK)).toHaveLength(2);
    });
  });

  test("asks for a password before sending anything", async () => {
    const api = installFakeApi();
    const { user } = await renderInApp(
      <ViewerGate failure="password" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: "Watch" }));

    expect(await screen.findByText("Enter the password")).toBeVisible();
    expect(api.requests).toHaveLength(0);
  });

  test("sends a viewer of a members-only video to sign in and back", async () => {
    installFakeApi();
    await renderInApp(
      <ViewerGate failure="sign-in" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={vi.fn()} />,
      {
        paths: ["/sign-in"],
      },
    );

    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link).toHaveAttribute("href", "/sign-in?redirect=%2Fv%2Fpb_abc");
    expect(link).not.toHaveAttribute("target");
  });

  test("opens sign-in in a new tab from an embed", async () => {
    installFakeApi();
    await renderInApp(
      <ViewerGate failure="sign-in" playbackId="pb_abc" returnTo="/v/pb_abc" onUnlock={vi.fn()} framed />,
      { paths: ["/sign-in"] },
    );

    expect(screen.getByRole("link", { name: /Sign in/ })).toHaveAttribute("target", "_blank");
  });
});
