// @vitest-environment jsdom
import { render, renderHook, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, test, vi } from "vitest";

import { LocalDate } from "#app/components/local-date";
import { useReducedMotion } from "#app/lib/use-reduced-motion";

function stubReducedMotion(reduce: boolean) {
  vi.mocked(globalThis.matchMedia).mockImplementation((query: string) => ({
    matches: reduce && query === "(prefers-reduced-motion: reduce)",
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    // oxlint-disable-next-line typescript/no-deprecated -- MediaQueryList still declares it, so the stub must have it
    addListener: vi.fn(),
    // oxlint-disable-next-line typescript/no-deprecated -- MediaQueryList still declares it, so the stub must have it
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  }));
}

afterEach(() => {
  stubReducedMotion(false);
});

describe("useReducedMotion (WEB-17)", () => {
  test("follows prefers-reduced-motion", () => {
    stubReducedMotion(true);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(true);
    stubReducedMotion(false);
    expect(renderHook(() => useReducedMotion()).result.current).toBe(false);
  });
});

describe("LocalDate (WEB-34)", () => {
  test("renders a time element with the ISO value", () => {
    render(<LocalDate value="2026-12-08T10:00:00.000Z" />);
    const time = screen.getByText("Dec 8, 2026");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("datetime", "2026-12-08T10:00:00.000Z");
  });

  test("shows UTC in the server's HTML and the viewer's zone after hydration", () => {
    const format = vi.spyOn(Date.prototype, "toLocaleDateString");
    renderToString(<LocalDate value="2026-12-08T10:00:00.000Z" />);
    expect(format).toHaveBeenLastCalledWith("en-US", expect.objectContaining({ timeZone: "UTC" }));
    render(<LocalDate value="2026-12-08T10:00:00.000Z" />);
    expect(format).toHaveBeenLastCalledWith("en-US", expect.objectContaining({ timeZone: undefined }));
    format.mockRestore();
  });

  test("shows a dash for a missing date", () => {
    render(<LocalDate value={null} />);
    expect(screen.getByText("—")).toBeInTheDocument();
  });
});
