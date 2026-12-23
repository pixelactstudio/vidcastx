import { Button } from "@vidcastx/ui/components/button";

import type { AuditFilters } from "#app/features/audit-log/api/audit-queries";
import { DateField } from "#app/components/date-field";
import { FilterMenu, Toolbar, ToolbarFilters } from "#app/components/toolbar";
import { AUDIT_ACTIONS, AUDIT_KINDS } from "#app/features/audit-log/constants/audit-terms";
import { daysAgoDate } from "#app/features/audit-log/utils/audit-format";
import { formatDate } from "#app/lib/format";

export interface AuditChoice {
  filters: AuditFilters;
  /** How far back was asked: a number of days, `date`, or empty. */
  period: string;
}

export const NO_CHOICE: AuditChoice = {
  filters: { targetType: "", actorUserId: "", action: "", since: "" },
  period: "",
};

const PERIODS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "date", label: "Since a date" },
];

/** The actions of a kind, or all of them. */
function actionsOf(kind: string) {
  const all = Object.keys(AUDIT_ACTIONS);
  const own = all.filter((action) => action.startsWith(`${kind}.`));
  return (kind === "" || own.length === 0 ? all : own).map((action) => ({ value: action, label: action }));
}

/** Narrow the log: by what changed, by the action, by how far back and by who. */
export function AuditFilterBar({
  choice,
  members,
  onChange,
}: {
  choice: AuditChoice;
  members: readonly { userId: string; name: string }[];
  onChange: (next: AuditChoice) => void;
}) {
  const { filters, period } = choice;
  const set = (change: Partial<AuditFilters>) => {
    onChange({ period, filters: { ...filters, ...change } });
  };
  const kind = AUDIT_KINDS.find((entry) => entry.value === filters.targetType);
  const person = members.find((member) => member.userId === filters.actorUserId);
  const narrowed = choice.period !== "" || Object.values(filters).some((value) => value !== "");

  return (
    <Toolbar>
      <ToolbarFilters>
        <FilterMenu
          label="Show"
          anyLabel="Everything"
          value={filters.targetType || undefined}
          options={AUDIT_KINDS}
          chosenText={`Show: ${kind?.label ?? ""}`}
          onValueChange={(next) => {
            const targetType = next ?? "";
            const keeps = targetType === "" || filters.action.startsWith(`${targetType}.`);
            set({ targetType, action: keeps ? filters.action : "" });
          }}
        />
        <span className={filters.action ? "contents" : "contents max-md:hidden"}>
          <FilterMenu
            label="Action"
            anyLabel="Any action"
            value={filters.action || undefined}
            options={actionsOf(filters.targetType)}
            chosenText={`Action: ${filters.action}`}
            onValueChange={(next) => {
              set({ action: next ?? "" });
            }}
          />
        </span>
        <FilterMenu
          label="Time"
          anyLabel="Any time"
          value={period || undefined}
          options={PERIODS}
          chosenText={filters.since ? `Since ${formatDate(filters.since)}` : "Since a date"}
          onValueChange={(next) => {
            const chosen = next ?? "";
            const since = chosen === "" || chosen === "date" ? "" : daysAgoDate(Number(chosen));
            onChange({ period: chosen, filters: { ...filters, since } });
          }}
        />
        <FilterMenu
          label="Person"
          anyLabel="Anyone"
          value={filters.actorUserId || undefined}
          options={members.map((member) => ({ value: member.userId, label: member.name }))}
          chosenText={`By ${person?.name ?? ""}`}
          onValueChange={(next) => {
            set({ actorUserId: next ?? "" });
          }}
        />
      </ToolbarFilters>
      {period === "date" ? (
        <DateField
          label="Since"
          className="w-40"
          value={filters.since}
          onValueChange={(since) => {
            set({ since });
          }}
        />
      ) : null}
      {narrowed ? (
        <Button
          variant="ghost"
          onClick={() => {
            onChange(NO_CHOICE);
          }}
        >
          Clear filters
        </Button>
      ) : null}
    </Toolbar>
  );
}
