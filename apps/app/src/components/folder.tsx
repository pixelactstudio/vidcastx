import type { ComponentProps, CSSProperties } from "react";
import { ChevronRight } from "@untitledui/icons";

import { mergeProps, useRender } from "@vidcastx/ui/lib/render";
import { cn } from "@vidcastx/ui/lib/utils";

/** The front of the glyph, a lighter step of each folder colour, by the colour saved on the folder. */
const FRONTS: Record<string, string> = {
  "#64748b": "var(--color-utility-slate-300)",
  "#ef4444": "var(--color-utility-red-300)",
  "#f97316": "var(--color-utility-orange-300)",
  "#eab308": "var(--color-utility-yellow-300)",
  "#10b981": "var(--color-utility-emerald-300)",
  "#0ea5e9": "var(--color-utility-sky-300)",
  "#6366f1": "var(--color-utility-indigo-300)",
  "#ec4899": "var(--color-utility-pink-300)",
};

/** A folder in its colour, 24px. */
export function FolderGlyph({ color, className }: { color: string; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      className={cn("size-6 shrink-0", className)}
      // Any other colour gets its front mixed from itself: lighter on the light theme, deeper on the dark one.
      style={
        {
          "--back": color,
          "--front": FRONTS[color] ?? `color-mix(in oklab, ${color} 55%, var(--background))`,
        } as CSSProperties
      }
    >
      <path
        className="fill-(--back)"
        d="M2 6.5C2 5.12 3.12 4 4.5 4H8.6C9.26 4 9.9 4.27 10.36 4.74L11.36 5.76C11.52 5.92 11.74 6 11.96 6H19.5C20.88 6 22 7.12 22 8.5V17.5C22 18.88 20.88 20 19.5 20H4.5C3.12 20 2 18.88 2 17.5V6.5Z"
      />
      <path
        className="fill-(--front)"
        d="M2 11C2 9.9 2.9 9 4 9H20C21.1 9 22 9.9 22 11V17.5C22 18.88 20.88 20 19.5 20H4.5C3.12 20 2 18.88 2 17.5V11Z"
      />
    </svg>
  );
}

/** A folder in a picker or a list: glyph, name, chevron. A button by default; `render` takes a link. */
export function FolderRow({
  name,
  color,
  render,
  className,
  ...props
}: useRender.ComponentProps<"button"> & ComponentProps<"button"> & { name: string; color: string }) {
  return useRender({
    defaultTagName: "button",
    render,
    props: mergeProps<"button">(
      {
        className: cn(
          "text-secondary-foreground hover:bg-accent focus-visible:ring-ring flex min-h-9 w-full items-center gap-2 rounded-sm px-2 text-left text-sm outline-none focus-visible:ring-2 pointer-coarse:min-h-11",
          className,
        ),
        children: (
          <>
            <FolderGlyph color={color} />
            <span className="min-w-0 flex-1 truncate">{name}</span>
            <ChevronRight className="text-icon size-4 shrink-0" />
          </>
        ),
      },
      props,
    ),
  });
}
