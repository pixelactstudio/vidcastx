import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

import { assertFakeApiSatisfied, routeFetchToFakeApi } from "#app/test/fake-api";

/** jsdom lacks these browser APIs; Base UI and the app's layout code read them. */
class FakeObserver {
  observe = vi.fn();
  unobserve = vi.fn();
  disconnect = vi.fn();
  takeRecords = vi.fn(() => []);
}

vi.stubGlobal("ResizeObserver", FakeObserver);
vi.stubGlobal("IntersectionObserver", FakeObserver);
vi.stubGlobal(
  "matchMedia",
  vi.fn((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => false),
  })),
);
Element.prototype.scrollIntoView = vi.fn();
// The six-box code field asks what is under it, from a timer.
document.elementFromPoint = vi.fn(() => null);
window.scrollTo = vi.fn();

routeFetchToFakeApi();

afterEach(() => {
  cleanup();
  assertFakeApiSatisfied();
});
