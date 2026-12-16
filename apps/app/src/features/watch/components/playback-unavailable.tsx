import { Film } from "lucide-react";

import type { PlaybackFailure } from "#app/features/watch/utils/playback-load";
import { EmptyState } from "#app/components/empty-state";
import { FAILURE_COPY } from "#app/features/watch/utils/playback-load";

/** Why a public page has nothing to play. */
export function PlaybackUnavailable({ failure }: { failure: PlaybackFailure }) {
  const { title, description } = FAILURE_COPY[failure];
  return <EmptyState icon={Film} title={title} description={description} />;
}
