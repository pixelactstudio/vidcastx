import { LinkExternal01, VideoRecorderOff } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";

import { EmptyState } from "#app/components/empty-state";
import { env } from "#app/env";

/** The API answers 404 on every live route while `LIVE_ENABLED` is off. */
export function LiveOffState() {
  return (
    <EmptyState
      icon={VideoRecorderOff}
      title="Live streaming is off"
      description="This server does not run live streaming. Its owner can turn it on with LIVE_ENABLED and the live profile; see the live streaming docs."
    >
      {env.VITE_DOCS_URL ? (
        <a
          href={`${env.VITE_DOCS_URL.replace(/\/+$/, "")}/docs/live`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants({ variant: "outline" })}
        >
          Live streaming docs
          <LinkExternal01 />
        </a>
      ) : null}
    </EmptyState>
  );
}
