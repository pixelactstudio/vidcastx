import { cn } from "@vidcastx/ui/lib/utils";

import type { WatermarkValues } from "#app/features/settings/validator/watermark-schema";

const PLACES: Record<WatermarkValues["position"], string> = {
  "top-left": "top-8 left-0",
  "top-right": "top-0 right-0",
  "bottom-left": "bottom-0 left-0",
  "bottom-right": "right-0 bottom-0",
  center: "inset-x-0 top-1/2 -translate-y-1/2 text-center",
};

/** Where the text lands on the picture, at about its opacity. */
export function WatermarkPreview({ text, position, opacity }: WatermarkValues) {
  return (
    <div aria-hidden className="bg-media-placeholder relative aspect-video w-full max-w-80 overflow-hidden rounded-lg">
      <span className="bg-media-chip text-media-fg absolute top-2 left-2 rounded-sm px-1.5 text-xs">Preview</span>
      <span
        className={cn("text-media-fg absolute truncate px-2 py-1 text-xs", PLACES[position])}
        style={{ opacity: Number(opacity) / 100 }}
      >
        {text}
      </span>
    </div>
  );
}
