/** The language tile that leads a caption or audio track: `EN`, `PT`, or `AD` for an audio description. */
export function TrackCode({ code }: { code: string }) {
  return (
    <span
      aria-hidden
      className="bg-secondary text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md border font-mono text-xs font-medium uppercase"
    >
      {code.slice(0, 2)}
    </span>
  );
}
