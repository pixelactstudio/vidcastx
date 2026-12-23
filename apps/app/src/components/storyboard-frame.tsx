import type { StoryboardFrame as Frame } from "#app/lib/storyboard";

/** One frame of a storyboard's sprite sheet, filling its box. Decorative: name the moment next to it. */
export function StoryboardFrame({ frame, className }: { frame: Frame; className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox={`${String(frame.x)} ${String(frame.y)} ${String(frame.width)} ${String(frame.height)}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
    >
      <image href={frame.url} />
    </svg>
  );
}
