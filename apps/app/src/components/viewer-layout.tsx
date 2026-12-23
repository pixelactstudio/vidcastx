import type { ReactNode } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

interface ViewerLayoutProps {
  player: ReactNode;
  /** The title and what stands under it. */
  about: ReactNode;
  /** Beside the player from 1024, under the rest below that. */
  panel?: ReactNode;
}

/**
 * The film, what is said about it and the panel of the watch page and the public playlist. On a phone the
 * player runs from edge to edge and stays at the top while the page scrolls.
 */
export function ViewerLayout({ player, about, panel }: ViewerLayoutProps) {
  return (
    <div
      className={cn(
        "flex w-full flex-col md:mx-auto md:px-8 md:pt-6 md:pb-8",
        panel
          ? "max-w-360 lg:grid lg:grid-cols-[minmax(0,1fr)_22.5rem] lg:grid-rows-[auto_1fr] lg:gap-x-6"
          : "max-w-296",
      )}
    >
      <div className="bg-media-bg max-md:sticky max-md:top-0 max-md:z-20 md:overflow-hidden md:rounded-xl">
        {player}
      </div>
      <div className="min-w-0 px-4 py-4 md:px-0 md:pt-5 md:pb-0">{about}</div>
      {panel ? (
        <div className="border-border flex min-h-0 min-w-0 flex-col border-t md:mt-6 md:max-h-128 md:rounded-xl md:border lg:sticky lg:top-6 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:h-[calc(100dvh-7.5rem)] lg:max-h-none lg:min-h-96 lg:self-start">
          {panel}
        </div>
      ) : null}
    </div>
  );
}
