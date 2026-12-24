import { Check, Copy01 } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";

import { useCopy } from "#app/lib/use-copy";

/** Copies `value` to the clipboard. */
export function CopyButton({
  value,
  label = "Copy",
  iconOnly = false,
  size = "sm",
  variant = "outline",
}: {
  value: string;
  label?: string;
  /** A bare icon button, for inside a copy field or beside an ID. */
  iconOnly?: boolean;
  size?: "sm" | "default";
  /** `link` is the bare text beside a heading, without an icon. */
  variant?: "outline" | "link";
}) {
  const { copied, copy } = useCopy();
  const run = () => {
    void copy(value);
  };

  if (iconOnly) {
    return (
      <Button type="button" variant="ghost" size="icon-xs" aria-label={copied ? "Copied" : label} onClick={run}>
        {copied ? <Check className="text-success!" /> : <Copy01 />}
      </Button>
    );
  }

  return (
    <Button type="button" variant={variant} size={size} onClick={run}>
      {variant === "link" ? null : copied ? <Check /> : <Copy01 />}
      {copied ? "Copied" : label}
    </Button>
  );
}
