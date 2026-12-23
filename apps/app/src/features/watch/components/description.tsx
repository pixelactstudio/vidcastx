import { useEffect, useRef, useState } from "react";

import { cn } from "@vidcastx/ui/lib/utils";

/** What the video is about: three lines, and "Show more" when there is more. */
export function Description({ text }: { text: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  const paragraphs = text.split("\n").filter((line) => line.trim() !== "");

  useEffect(() => {
    const element = box.current;
    if (!element || open) return;
    const measure = () => {
      setCut(element.scrollHeight > element.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [open, text]);

  return (
    <div className="flex max-w-184 flex-col items-start gap-2">
      <div
        ref={box}
        className={cn("text-secondary-foreground w-full text-base wrap-anywhere md:text-sm", !open && "line-clamp-3")}
      >
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="not-first:mt-2">
            {paragraph}
          </p>
        ))}
      </div>
      {cut ? (
        <button
          type="button"
          aria-expanded={open}
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring rounded-xs text-sm font-semibold outline-none focus-visible:ring-2 pointer-coarse:min-h-11"
          onClick={() => {
            setOpen(!open);
          }}
        >
          {open ? "Show less" : "Show more"}
        </button>
      ) : null}
    </div>
  );
}
