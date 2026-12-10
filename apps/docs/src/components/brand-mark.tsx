/** The Vidcastx mark: a play glyph in a square, with the name beside it unless `iconOnly`. */
export function BrandMark({ iconOnly = false }: { iconOnly?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="bg-fd-primary text-fd-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-md"
        aria-hidden
      >
        <svg viewBox="0 0 16 16" className="size-3" fill="currentColor">
          <path d="M4 2.5v11a.5.5 0 0 0 .77.42l8.5-5.5a.5.5 0 0 0 0-.84l-8.5-5.5A.5.5 0 0 0 4 2.5Z" />
        </svg>
      </span>
      {iconOnly ? (
        <span className="sr-only">Vidcastx</span>
      ) : (
        <span className="text-[15px] font-semibold tracking-tight">Vidcastx</span>
      )}
    </span>
  );
}
