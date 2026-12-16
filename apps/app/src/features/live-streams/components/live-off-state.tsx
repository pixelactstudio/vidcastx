import { Radio } from "lucide-react";

import { EmptyState } from "#app/components/empty-state";

/** The API answers 404 on every live route while `LIVE_ENABLED` is off. */
export function LiveOffState() {
  return (
    <EmptyState
      icon={Radio}
      title="Live streaming is off"
      description="This server does not run live streaming. Its owner can turn it on with LIVE_ENABLED and the live profile; see the live streaming docs."
    />
  );
}
