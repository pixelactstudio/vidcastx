// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { AppPlayer } from "#app/components/app-player";

// WEB-28: the dashboard plays videos without counting views; public pages count them.
describe("AppPlayer", () => {
  test("counts views by default", () => {
    const html = renderToStaticMarkup(<AppPlayer playbackId="pb_public" />);
    expect(html).toContain('playback-id="pb_public"');
    expect(html).not.toContain("disable-tracking");
  });

  test("marks the player disable-tracking when views should not count", () => {
    const html = renderToStaticMarkup(<AppPlayer playbackId="pb_preview" countViews={false} />);
    expect(html).toContain("disable-tracking");
  });
});
