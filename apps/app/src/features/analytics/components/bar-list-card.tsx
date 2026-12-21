import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";
import { cn } from "@vidcastx/ui/lib/utils";

export interface BarRow {
  label: string;
  value: number;
  /** How the value reads: a count, or a share. */
  text: string;
  /** A machine name, such as a host. */
  mono?: boolean;
}

interface BarListCardProps {
  title: string;
  description?: string;
  rows: readonly BarRow[];
  empty: string;
}

/** A ranking: names with their figure and a bar, the longest being the largest. */
export function BarListCard({ title, description, rows, empty }: BarListCardProps) {
  const top = Math.max(1, ...rows.map((row) => row.value));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-muted-foreground text-sm">{empty}</p>
        ) : (
          <ul aria-label={title} className="flex flex-col gap-3">
            {rows.map((row) => (
              <li key={row.label} className="flex flex-col gap-1.5">
                <div className="flex justify-between gap-3 text-sm">
                  <span className={cn("truncate font-medium", row.mono && "font-mono font-normal")}>{row.label}</span>
                  <span className="text-muted-foreground shrink-0 tabular-nums">{row.text}</span>
                </div>
                <div aria-hidden className="bg-muted h-1.5 rounded-full">
                  <div
                    className="bg-chart-1 h-full rounded-full"
                    style={{ width: `${String((row.value / top) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
