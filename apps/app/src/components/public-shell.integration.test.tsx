// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";

import { PublicShell } from "#app/components/public-shell";

describe("PublicShell", () => {
  test("shows the organization's initials when its logo does not load", () => {
    const { container } = render(
      <PublicShell brandName="Harbour Trust" logoUrl="https://logos.example/missing.svg">
        content
      </PublicShell>,
    );
    const logo = container.querySelector("img");
    expect(logo).not.toBeNull();
    if (logo) fireEvent.error(logo);

    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("HT")).toBeInTheDocument();
  });
});
