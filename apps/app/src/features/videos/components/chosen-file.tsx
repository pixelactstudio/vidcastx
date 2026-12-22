import { XClose } from "@untitledui/icons";
import type { Icon } from "@vidcastx/ui/lib/icon";

import { Button } from "@vidcastx/ui/components/button";

import { formatBytes } from "#app/lib/format";

/** The file picked in a dialog, before it is sent. */
export function ChosenFile({ file, icon: Icon, onRemove }: { file: File; icon: Icon; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border px-3 py-2">
      <Icon className="text-muted-foreground size-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-sm font-medium" title={file.name}>
        {file.name}
      </span>
      <span className="text-muted-foreground text-xs tabular-nums">{formatBytes(file.size)}</span>
      <Button type="button" variant="ghost" size="icon-xs" aria-label={`Remove ${file.name}`} onClick={onRemove}>
        <XClose />
      </Button>
    </div>
  );
}
