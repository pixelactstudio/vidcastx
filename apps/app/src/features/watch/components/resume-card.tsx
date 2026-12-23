import { Play } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { formatDuration } from "#app/lib/format";

interface ResumeCardProps {
  at: number;
  duration: number | null;
  onResume: () => void;
  onDismiss: () => void;
}

/** The embed's "Welcome back": resume where the viewer left off (MKT-27), over the player. */
export function ResumeCard({ at, duration, onResume, onDismiss }: ResumeCardProps) {
  const stopped = formatDuration(Math.floor(at));
  return (
    <div className="bg-media-scrim absolute inset-0 flex items-center justify-center overflow-auto p-4">
      <section
        aria-label="Welcome back"
        className="bg-background text-foreground flex w-full max-w-85 flex-col gap-3 rounded-2xl border p-5 text-left"
      >
        <div>
          <h2 className="text-base font-semibold">Welcome back</h2>
          <p className="text-muted-foreground text-sm">
            You stopped at {stopped}
            {duration === null ? "" : ` of ${formatDuration(duration)}`}.
          </p>
        </div>
        {duration === null || duration <= 0 ? null : (
          <div aria-hidden className="bg-muted h-1 overflow-hidden rounded-full">
            <div className="bg-brand h-full" style={{ width: `${String(Math.min(100, (at / duration) * 100))}%` }} />
          </div>
        )}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={onResume}>
            <Play />
            Resume at {stopped}
          </Button>
          <Button variant="outline" onClick={onDismiss}>
            Start over
          </Button>
        </div>
      </section>
    </div>
  );
}
