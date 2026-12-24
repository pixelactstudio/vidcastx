import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@vidcastx/ui/components/dialog";
import { Kbd, KbdGroup } from "@vidcastx/ui/components/kbd";

import { usePaletteShortcutLabel } from "#app/features/shell/hooks/use-palette-shortcut-label";
import { SHORTCUTS } from "#app/features/shell/utils/shortcuts";

const GROUPS = ["Create", "Go to", "Help"] as const;

function Keys({ hint }: { hint: string }) {
  return (
    <KbdGroup>
      {hint.split(" ").map((key) => (
        <Kbd key={key}>{key}</Kbd>
      ))}
    </KbdGroup>
  );
}

/** Every keyboard shortcut; `?` opens it. */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const palette = usePaletteShortcutLabel();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>They work anywhere, except while you type.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {GROUPS.map((group) => (
            <section key={group} className="flex flex-col gap-1">
              <h3 className="text-quaternary text-xs font-medium">{group}</h3>
              <ul className="divide-border divide-y">
                {group === "Help" ? (
                  <li className="flex items-center justify-between py-2 text-sm">
                    Search and commands
                    <Keys hint={palette} />
                  </li>
                ) : null}
                {SHORTCUTS.filter((shortcut) => shortcut.group === group).map((shortcut) => (
                  <li key={shortcut.id} className="flex items-center justify-between py-2 text-sm">
                    {shortcut.label}
                    <Keys hint={shortcut.hint} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
