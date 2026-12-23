// @vitest-environment jsdom
import { screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { RouteError } from "#app/components/route-error";
import { ApiError } from "#app/lib/api-error";
import { InAppShellContext } from "#app/lib/in-app-shell";
import { renderInApp } from "#app/test/render";

function show(error: Error) {
  return renderInApp(
    <InAppShellContext value>
      <RouteError error={error} reset={() => undefined} />
    </InAppShellContext>,
  );
}

describe("RouteError", () => {
  test("says the reason the API gave", async () => {
    await show(new ApiError(403, "You cannot open this"));

    expect(screen.getByText("You cannot open this.")).toBeInTheDocument();
  });

  test("does not blame the server for a fault in the page", async () => {
    await show(new TypeError("Cannot read properties of null (reading 'id')"));

    expect(screen.getByText("Try again, or reload the page.")).toBeInTheDocument();
    expect(screen.queryByText(/server|null/)).not.toBeInTheDocument();
  });
});
