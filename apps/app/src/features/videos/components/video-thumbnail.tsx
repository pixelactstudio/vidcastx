import { Film } from "lucide-react";

import { cn } from "@vidcastx/ui/lib/utils";

/** A video's poster at 16:9, or a placeholder until it has one. */
export function VideoThumbnail({ url, className }: { url: string | null | undefined; className?: string }) {
  return (
    <div className={cn("bg-muted relative aspect-video shrink-0 overflow-hidden rounded-md", className)}>
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-cover" />
      ) : (
        <div className="text-muted-foreground flex size-full items-center justify-center">
          <Film className="size-4" />
        </div>
      )}
    </div>
  );
}
