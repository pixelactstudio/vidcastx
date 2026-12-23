import type { ReactNode } from "react";
import { useId } from "react";

import { Switch } from "@vidcastx/ui/components/switch";

import { SettingRow } from "#app/components/setting-row";

/** A setting that is on or off. */
export function SwitchRow({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  title: string;
  description?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <SettingRow title={title} description={description} htmlFor={id}>
      <Switch id={id} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </SettingRow>
  );
}
