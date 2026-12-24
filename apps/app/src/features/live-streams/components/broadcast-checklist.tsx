import { AlertTriangle, CheckCircle, Circle } from "@untitledui/icons";

export interface CheckItem {
  label: string;
  detail: string;
  state: "ok" | "waiting" | "warning";
}

const ICONS = {
  ok: { icon: CheckCircle, className: "text-success", name: "Ready" },
  waiting: { icon: Circle, className: "text-icon", name: "Not yet" },
  warning: { icon: AlertTriangle, className: "text-warning", name: "Warning" },
} as const;

/** What to look at before going live. */
export function BroadcastChecklist({ items }: { items: CheckItem[] }) {
  return (
    <section aria-label="Before you go live" className="border-border flex flex-col gap-2 rounded-xl border p-5">
      <h2 className="text-foreground text-base font-semibold">Before you go live</h2>
      <ul aria-label="Ready to go live">
        {items.map((item) => {
          const { icon: Icon, className, name } = ICONS[item.state];
          return (
            <li
              key={item.label}
              className="border-border flex items-start gap-3 border-b py-3 last:border-b-0 last:pb-0"
            >
              <Icon aria-label={name} className={`mt-0.5 size-4 shrink-0 ${className}`} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <p className="text-foreground text-sm font-medium">{item.label}</p>
                <p className="text-muted-foreground truncate text-xs">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
