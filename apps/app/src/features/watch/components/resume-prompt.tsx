import { RefreshCcw01, XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { formatDuration } from "#app/lib/format";

/** "Resume at 3:21": where the viewer left off (MKT-27). */
export function ResumePrompt({ at, onResume, onDismiss }: { at: number; onResume: () => void; onDismiss: () => void }) {
  return (
    <div className="bg-muted flex items-center gap-2 rounded-md px-3 py-2 text-sm">
      <span>You stopped at {formatDuration(Math.floor(at))}.</span>
      <Button size="sm" variant="outline" onClick={onResume}>
        <RefreshCcw01 />
        Resume
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className="ml-auto"
        aria-label="Start from the beginning"
        onClick={onDismiss}
      >
        <XClose />
      </Button>
    </div>
  );
}
