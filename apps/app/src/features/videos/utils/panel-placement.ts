import { cn } from "@vidcastx/ui/lib/utils";

/**
 * Where the panel stands: beside the player from 1280px (under the tabs below that, where it is the
 * Transcript tab). One with a list reaches the foot of the window and stays there; one with only a
 * message is as tall as the player.
 */
export function panelPlacement(listed: boolean): string {
  return cn(
    "md:border-border bg-background flex min-h-0 min-w-0 flex-col md:overflow-hidden md:rounded-xl md:border xl:col-start-2 xl:row-start-1",
    listed
      ? "max-xl:md:h-130 xl:sticky xl:top-22 xl:row-span-2 xl:h-[calc(100dvh-14.125rem)] xl:min-h-103.5 xl:self-start"
      : "max-xl:md:min-h-103.5",
  );
}
