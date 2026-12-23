import { vi } from "vitest";

/** Answers the media query for a phone, so the page lays itself out as on one. */
export function screenIs(phone: boolean) {
  vi.mocked(globalThis.matchMedia).mockImplementation((query: string) => ({
    matches: phone && query === "(max-width: 767px)",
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
