import { Share2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { formatDuration } from "#app/lib/format";
import { withOptions } from "#app/lib/share-links";
import { useCopy } from "#app/lib/use-copy";

interface EmbedShareMenuProps {
  /** The link to hand out: the watch page, or the embed when the watch page is off. */
  url: string;
  /** Where the viewer is, in whole seconds; 0 offers no link to a moment. */
  currentTime: number;
}

/** "Share" over the embed: copy the link, or the link that starts here. */
export function EmbedShareMenu({ url, currentTime }: EmbedShareMenuProps) {
  const { copy } = useCopy();
  const share = async (link: string) => {
    if (await copy(link)) toast.success("Link copied");
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button size="sm" className="bg-media-scrim text-media-fg hover:bg-media-scrim pointer-events-auto" />}
      >
        <Share2 />
        Share
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto">
        <DropdownMenuItem
          onClick={() => {
            void share(url);
          }}
        >
          Copy link
        </DropdownMenuItem>
        {currentTime > 0 ? (
          <DropdownMenuItem
            onClick={() => {
              void share(withOptions(url, { startAt: currentTime }));
            }}
          >
            Copy link at {formatDuration(currentTime)}
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
