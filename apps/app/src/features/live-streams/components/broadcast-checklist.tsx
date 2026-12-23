import { CircleCheck, CircleDashed, TriangleAlert } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@vidcastx/ui/components/card";

export interface CheckItem {
  label: string;
  detail: string;
  state: "ok" | "waiting" | "warning";
}

const ICONS = {
  ok: { icon: CircleCheck, className: "text-success", name: "Ready" },
  waiting: { icon: CircleDashed, className: "text-quaternary", name: "Not yet" },
  warning: { icon: TriangleAlert, className: "text-warning", name: "Warning" },
} as const;

/** What to look at before going live. */
export function BroadcastChecklist({ items }: { items: CheckItem[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Ready to go live</CardTitle>
        <CardDescription>We check these before you start.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul aria-label="Ready to go live">
          {items.map((item) => {
            const { icon: Icon, className, name } = ICONS[item.state];
            return (
              <li key={item.label} className="flex items-start gap-3 border-b py-3 last:border-b-0">
                <Icon aria-label={name} className={`mt-0.5 size-4 shrink-0 ${className}`} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-sm font-medium">{item.label}</p>
                  <p className="text-muted-foreground truncate text-xs">{item.detail}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
