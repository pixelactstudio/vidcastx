import { encode } from "uqr";

import { cn } from "@vidcastx/ui/lib/utils";

import { qrPath } from "#app/lib/qr-path";

/** One module in pixels: a whole number, so every module is drawn alike. */
const MODULE = 3;

/**
 * `value` as a QR code, dark on white in both themes because phones read nothing else reliably. The white
 * edge around it is the quiet zone a reader needs.
 */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { data, size } = encode(value, { border: 0 });
  return (
    <span className={cn("bg-media-fg border-border inline-flex w-fit shrink-0 rounded-md border p-3", className)}>
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${String(size)} ${String(size)}`}
        width={size * MODULE}
        height={size * MODULE}
        shapeRendering="crispEdges"
        className="fill-media-bg"
      >
        <path d={qrPath(data)} />
      </svg>
    </span>
  );
}
