import type { Icon } from "@vidcastx/ui/lib/icon";
import { AlertTriangle, Clock, Lock01, Users01, VideoRecorderOff } from "@untitledui/icons";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

const ICONS: Record<PlaybackFailure, Icon> = {
  "not-found": VideoRecorderOff,
  "needs-token": Lock01,
  "bad-token": Clock,
  "not-ready": Clock,
  failed: AlertTriangle,
  unavailable: AlertTriangle,
  password: Lock01,
  "sign-in": Users01,
  "members-only": Users01,
};

/** Why a public page or embed has nothing to play. */
export function PlaybackUnavailable({ failure }: { failure: PlaybackFailure }) {
  const { title, description } = FAILURE_COPY[failure];
  const Icon = ICONS[failure];
  return (
    <section className="m-auto flex max-w-sm flex-col items-center gap-4 p-4 text-center">
      <span aria-hidden className="flex size-12 items-center justify-center rounded-lg border shadow-xs">
        <Icon className="size-6" />
      </span>
      <div className="flex flex-col gap-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
    </section>
  );
}
