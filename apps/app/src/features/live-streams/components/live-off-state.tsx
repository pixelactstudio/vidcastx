import { VideoRecorderOff } from "@untitledui/icons";

import { buttonVariants } from "@vidcastx/ui/components/button";
import { cn } from "@vidcastx/ui/lib/utils";

import { EmptyState } from "#app/components/empty-state";
import { env } from "#app/env";

/** The API answers 404 on every live route while `LIVE_ENABLED` is off. */
export function LiveOffState() {
  return (
    <EmptyState
      icon={VideoRecorderOff}
      title="Live streaming is off"
      description="This server does not run live streaming. Its owner can turn it on with LIVE_ENABLED and the live profile."
    >
      {env.VITE_DOCS_URL ? (
        <a
          href={`${env.VITE_DOCS_URL.replace(/\/+$/, "")}/docs/live`}
          target="_blank"
          rel="noreferrer"
          className={cn(buttonVariants({ variant: "outline" }))}
        >
          Read the docs
        </a>
      ) : null}
    </EmptyState>
  );
}
