import type { LucideIcon } from "lucide-react";
import { Clock, Lock, TriangleAlert, Users, VideoOff } from "lucide-react";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

const ICONS: Record<PlaybackFailure, LucideIcon> = {
  "not-found": VideoOff,
  "needs-token": Lock,
  "bad-token": Clock,
  "not-ready": Clock,
  failed: TriangleAlert,
  unavailable: TriangleAlert,
  password: Lock,
  "sign-in": Users,
  "members-only": Users,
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
