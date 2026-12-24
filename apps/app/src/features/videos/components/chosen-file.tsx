import type { Icon } from "@vidcastx/ui/lib/icon";
import { XClose } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { formatBytes } from "#app/lib/format";

/** The file picked in a dialog, before it is sent. */
export function ChosenFile({ file, icon: Icon, onRemove }: { file: File; icon: Icon; onRemove: () => void }) {
  return (
    <div className="border-border flex items-center gap-3 rounded-lg border p-3">
      <Icon className="text-muted-foreground size-5 shrink-0" aria-hidden />
      <span className="flex min-w-0 flex-1 flex-col text-sm">
        <span className="text-foreground truncate font-medium" title={file.name}>
          {file.name}
        </span>
        <span className="text-muted-foreground tabular-nums">{formatBytes(file.size)}</span>
      </span>
      <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${file.name}`} onClick={onRemove}>
        <XClose />
      </Button>
    </div>
  );
}
