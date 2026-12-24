import type { ComponentProps } from "react";
import { ImageZoom } from "fumadocs-ui/components/image-zoom";

/** A screenshot in a page, which opens full size on click. */
export function ZoomImage({ src, ...props }: ComponentProps<"img">) {
  if (typeof src !== "string") return null;
  return <ImageZoom src={src} {...props} />;
}
