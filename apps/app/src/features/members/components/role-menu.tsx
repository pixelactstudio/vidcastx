import type { OrgRole } from "#app/lib/permissions";
import { ChevronDown } from "@untitledui/icons";

import { Button } from "@vidcastx/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@vidcastx/ui/components/dropdown-menu";

import { ROLE_LABELS } from "#app/features/members/utils/role-labels";

/** A role in the table that can be changed where it stands. */
export function RoleMenu({
  name,
  role,
  roles,
  disabled,
  onChange,
}: {
  name: string;
  role: OrgRole;
  roles: readonly OrgRole[];
  disabled: boolean;
  onChange: (role: OrgRole) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Role of ${name}: ${ROLE_LABELS[role]}`}
        disabled={disabled}
        render={<Button variant="ghost" size="xs" className="text-foreground -ml-2.75" />}
      >
        {ROLE_LABELS[role]}
        <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-40">
        <DropdownMenuRadioGroup
          value={role}
          onValueChange={(next: unknown) => {
            const chosen = roles.find((option) => option === next);
            if (chosen && chosen !== role) onChange(chosen);
          }}
        >
          {roles.map((option) => (
            <DropdownMenuRadioItem key={option} value={option} closeOnClick>
              {ROLE_LABELS[option]}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
